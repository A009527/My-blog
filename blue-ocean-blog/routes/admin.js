'use strict';

/** 后台管理 API（除登录外均需鉴权） */

const express = require('express');
const path = require('node:path');
const fs = require('node:fs');
const db = require('../lib/db');
const auth = require('../lib/auth');
const md = require('../lib/markdown');
const {
  escapeHtml, cleanText, makeSlug, uniqueSlug, cleanTags
} = require('../lib/sanitize');

const router = express.Router();
const UPLOAD_DIR = path.join(__dirname, '..', 'public', 'uploads');

/* ---------------- 登录 / 会话 ---------------- */
router.post('/login', (req, res) => {
  const { password } = req.body || {};
  if (!auth.verifyPassword(password)) {
    return res.status(401).json({ error: '密码错误' });
  }
  const token = auth.createSession(res);
  res.json({ ok: true, token });
});

router.post('/logout', (req, res) => {
  auth.destroySession(req, res);
  res.json({ ok: true });
});

router.get('/session', (req, res) => {
  if (!auth.isAuthenticated(req)) {
    return res.status(401).json({ authenticated: false });
  }
  res.json({ authenticated: true, lastLogin: auth.lastLogin(req) });
});

/* ---------------- 以下均需鉴权 ---------------- */
router.use(auth.requireAuth);

/* ---------------- 仪表盘 ---------------- */
router.get('/stats', (req, res) => {
  res.json(db.posts.stats());
});

router.get('/dashboard', (req, res) => {
  const stats = db.posts.stats();
  const start = db.getSetting('site').siteStartTime;
  let uptime = '0天';
  if (start && !Number.isNaN(new Date(start).getTime())) {
    const diff = Math.max(0, Date.now() - new Date(start).getTime());
    uptime = `${Math.floor(diff / 86400000)}天`;
  }
  res.json({
    stats,
    uptime,
    categories: db.categories.all().length,
    tags: db.tags.all().length,
    media: db.media.all().length,
    lastLogin: auth.lastLogin(req)
  });
});

/* ---------------- 站点设置 ---------------- */
router.get('/settings', (req, res) => {
  res.json({
    site: db.getSetting('site', db.DEFAULT_SETTINGS.site),
    about: db.getSetting('about', db.DEFAULT_SETTINGS.about),
    effects: db.getSetting('effects', db.DEFAULT_SETTINGS.effects)
  });
});

router.put('/settings', (req, res) => {
  const { site, about, effects } = req.body || {};
  if (site && typeof site === 'object') {
    const prev = db.getSetting('site', db.DEFAULT_SETTINGS.site);
    const has = (k) => Object.prototype.hasOwnProperty.call(site, k);
    // 未传该字段则保留原值；传空字符串则清空；非法时间回退到原值
    let startTime = prev.siteStartTime;
    if (has('siteStartTime')) {
      const raw = cleanText(site.siteStartTime).slice(0, 40);
      if (raw === '') startTime = '';
      else if (!Number.isNaN(new Date(raw).getTime())) startTime = raw;
    }
    const next = {
      name: has('name') ? (cleanText(site.name).slice(0, 60) || prev.name) : prev.name,
      subtitle: has('subtitle') ? cleanText(site.subtitle).slice(0, 120) : prev.subtitle,
      siteStartTime: startTime,
      defaultTheme: has('defaultTheme') && ['deep', 'light'].includes(site.defaultTheme) ? site.defaultTheme : prev.defaultTheme,
      perPage: has('perPage') ? Math.max(1, Math.min(50, Number(site.perPage) || prev.perPage)) : prev.perPage
    };
    db.setSetting('site', next);
  }
  if (about && typeof about === 'object') {
    const prev = db.getSetting('about', db.DEFAULT_SETTINGS.about);
    const has = (k) => Object.prototype.hasOwnProperty.call(about, k);
    const socials = has('socials') && Array.isArray(about.socials)
      ? about.socials.slice(0, 10).map(s => ({ label: cleanText(s.label).slice(0, 20), url: cleanText(s.url).slice(0, 200) })).filter(s => s.label && s.url)
      : prev.socials;
    const next = {
      name: has('name') ? cleanText(about.name).slice(0, 40) : prev.name,
      role: has('role') ? cleanText(about.role).slice(0, 60) : prev.role,
      city: has('city') ? cleanText(about.city).slice(0, 60) : prev.city,
      bio: has('bio') ? cleanText(about.bio).slice(0, 500) : prev.bio,
      avatar: has('avatar') ? cleanText(about.avatar).slice(0, 300) : prev.avatar,
      skills: has('skills') ? cleanTags(about.skills) : prev.skills,
      socials
    };
    db.setSetting('about', next);
  }
  if (effects && typeof effects === 'object') {
    const prev = db.getSetting('effects', db.DEFAULT_SETTINGS.effects);
    db.setSetting('effects', {
      fireworks: effects.fireworks === undefined ? prev.fireworks : !!effects.fireworks,
      cursorGlow: effects.cursorGlow === undefined ? prev.cursorGlow : !!effects.cursorGlow,
      bgIntensity: Math.max(0, Math.min(2, Number(effects.bgIntensity ?? prev.bgIntensity)))
    });
  }
  res.json({ ok: true, settings: {
    site: db.getSetting('site'), about: db.getSetting('about'), effects: db.getSetting('effects')
  } });
});

/* ---------------- 文章管理 ---------------- */
router.get('/posts', (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 20));
  const filter = {
    status: ['draft', 'published'].includes(req.query.status) ? req.query.status : undefined,
    category_id: Number(req.query.category) || undefined,
    search: String(req.query.search || '').trim().slice(0, 60) || undefined,
    sort: String(req.query.sort || 'updated'),
    limit,
    offset: (page - 1) * limit
  };
  res.json({
    list: db.posts.all(filter),
    pagination: { page, limit, total: db.posts.count(filter) }
  });
});

router.get('/posts/:id', (req, res) => {
  const post = db.posts.byId(Number(req.params.id));
  if (!post) return res.status(404).json({ error: '文章不存在' });
  res.json({ post });
});

function normalizePostInput(body, { creating }) {
  const title = cleanText(body.title).trim().slice(0, 200);
  if (!title) throw new Error('标题不能为空');
  let slug = cleanText(body.slug).trim();
  if (!slug) slug = uniqueSlug(makeSlug(title), s => db.posts.slugExists(s));
  else {
    slug = makeSlug(slug);
    if (db.posts.slugExists(slug, body.id)) throw new Error('该 slug 已被其它文章使用');
  }
  return {
    title,
    slug,
    excerpt: cleanText(body.excerpt).trim().slice(0, 300),
    cover: cleanText(body.cover).slice(0, 300),
    category_id: Number(body.category_id) || null,
    tags: cleanTags(body.tags),
    content: cleanText(body.content || ''),
    status: ['draft', 'published'].includes(body.status) ? body.status : 'draft',
    pinned: !!body.pinned,
    published_at: body.published_at ? cleanText(body.published_at).slice(0, 40) : undefined
  };
}

router.post('/posts', (req, res) => {
  try {
    const data = normalizePostInput(req.body || {}, { creating: true });
    res.json({ ok: true, post: db.posts.create(data) });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.put('/posts/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!db.posts.byId(id)) return res.status(404).json({ error: '文章不存在' });
    const data = normalizePostInput({ ...req.body, id }, { creating: false });
    res.json({ ok: true, post: db.posts.update(id, data) });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.delete('/posts/:id', (req, res) => {
  const ok = db.posts.remove(Number(req.params.id));
  res.json({ ok });
});

router.post('/posts/batch', (req, res) => {
  const { ids, action } = req.body || {};
  if (!Array.isArray(ids) || !ids.length) return res.status(400).json({ error: '未选择文章' });
  const map = {
    publish: { status: 'published' },
    draft: { status: 'draft' },
    pin: { pinned: true },
    unpin: { pinned: false }
  };
  if (action === 'delete') {
    let n = 0;
    ids.forEach(id => { if (db.posts.remove(Number(id))) n++; });
    return res.json({ ok: true, changed: n });
  }
  if (!map[action]) return res.status(400).json({ error: '未知操作' });
  const changed = db.posts.batchUpdate(ids.map(Number), map[action]);
  res.json({ ok: true, changed });
});

// Markdown 预览（服务端渲染，保证前后台一致）
router.post('/preview', (req, res) => {
  const html = md.render(String((req.body || {}).content || ''));
  res.json({ html });
});

/* ---------------- 分类管理 ---------------- */
router.get('/categories', (req, res) => {
  res.json({ list: db.categories.all() });
});

router.post('/categories', (req, res) => {
  const name = cleanText((req.body || {}).name).trim().slice(0, 40);
  if (!name) return res.status(400).json({ error: '分类名不能为空' });
  try {
    const slug = uniqueSlug(makeSlug(name), s => db.categories.all().some(c => c.slug === s));
    const row = db.categories.create(name, slug);
    res.json({ ok: true, category: row });
  } catch (e) {
    res.status(400).json({ error: '分类已存在' });
  }
});

router.put('/categories/:id', (req, res) => {
  const id = Number(req.params.id);
  const name = cleanText((req.body || {}).name).trim().slice(0, 40);
  if (!name) return res.status(400).json({ error: '分类名不能为空' });
  const slug = makeSlug(name) || `cat-${id}`;
  try {
    const ok = db.categories.rename(id, name, slug);
    res.json({ ok });
  } catch (e) {
    res.status(400).json({ error: '分类名已存在' });
  }
});

router.delete('/categories/:id', (req, res) => {
  const id = Number(req.params.id);
  const usage = db.categories.usage(id);
  if (usage > 0) return res.status(400).json({ error: `该分类下有 ${usage} 篇文章，请先转移后再删除` });
  db.categories.remove(id);
  res.json({ ok: true });
});

/* ---------------- 标签管理 ---------------- */
router.get('/tags', (req, res) => {
  res.json({ list: db.tags.all() });
});

router.post('/tags', (req, res) => {
  const name = cleanText((req.body || {}).name).trim().slice(0, 24);
  if (!name) return res.status(400).json({ error: '标签名不能为空' });
  const row = db.tags.create(name);
  if (!row) return res.status(400).json({ error: '标签已存在' });
  res.json({ ok: true, tag: row });
});

router.put('/tags/:id', (req, res) => {
  const row = db.db.prepare('SELECT name FROM tags WHERE id=?').get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: '标签不存在' });
  const name = cleanText((req.body || {}).name).trim().slice(0, 24);
  if (!name) return res.status(400).json({ error: '标签名不能为空' });
  db.tags.rename(row.name, name);
  res.json({ ok: true });
});

router.delete('/tags/:id', (req, res) => {
  const row = db.db.prepare('SELECT name FROM tags WHERE id=?').get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: '标签不存在' });
  const usage = db.tags.usage(row.name);
  if (usage > 0) return res.status(400).json({ error: `该标签被 ${usage} 篇文章使用，删除后将同时从文章中移除` });
  db.tags.remove(row.name);
  res.json({ ok: true });
});

/* ---------------- 媒体管理 ---------------- */
router.get('/media', (req, res) => {
  res.json({ list: db.media.all() });
});

router.delete('/media/:id', (req, res) => {
  const row = db.media.remove(Number(req.params.id));
  if (!row) return res.status(404).json({ error: '文件不存在' });
  try {
    const fp = path.join(UPLOAD_DIR, path.basename(row.filename));
    if (fs.existsSync(fp)) fs.unlinkSync(fp);
  } catch { /* 忽略删除失败 */ }
  res.json({ ok: true });
});

/* ---------------- 备份 / 恢复 ---------------- */
router.get('/backup', (req, res) => {
  const data = db.exportAll();
  res.setHeader('Content-Disposition', `attachment; filename="blog-backup-${new Date().toISOString().slice(0, 10)}.json"`);
  res.type('application/json').send(JSON.stringify(data, null, 2));
});

router.post('/import', (req, res) => {
  try {
    db.importAll(req.body);
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: '导入失败：' + e.message });
  }
});

module.exports = router;
