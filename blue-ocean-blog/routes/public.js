'use strict';

/** 前台公开 API（无需登录） */

const express = require('express');
const db = require('../lib/db');
const md = require('../lib/markdown');
const { escapeHtml } = require('../lib/sanitize');

const router = express.Router();

/** 公开站点设置（剔除任何敏感字段） */
function publicSettings() {
  const site = db.getSetting('site', db.DEFAULT_SETTINGS.site);
  const about = db.getSetting('about', db.DEFAULT_SETTINGS.about);
  const effects = db.getSetting('effects', db.DEFAULT_SETTINGS.effects);
  return {
    site: {
      name: site.name,
      subtitle: site.subtitle,
      siteStartTime: site.siteStartTime,
      defaultTheme: site.defaultTheme,
      perPage: site.perPage
    },
    about: {
      name: about.name,
      role: about.role,
      city: about.city,
      bio: about.bio,
      avatar: about.avatar,
      skills: Array.isArray(about.skills) ? about.skills : [],
      socials: Array.isArray(about.socials) ? about.socials : []
    },
    effects: {
      fireworks: !!effects.fireworks,
      cursorGlow: !!effects.cursorGlow,
      bgIntensity: Number(effects.bgIntensity) || 1
    }
  };
}

// GET /api/settings
router.get('/settings', (req, res) => {
  res.json(publicSettings());
});

// GET /api/posts 文章列表（仅已发布）
router.get('/posts', (req, res) => {
  const perPage = Math.max(1, Math.min(50, Number(db.getSetting('site').perPage) || 6));
  const page = Math.max(1, Number(req.query.page) || 1);
  const filter = {
    status: 'published',
    search: String(req.query.search || '').trim().slice(0, 60) || undefined,
    category_id: Number(req.query.category) || undefined,
    tag: String(req.query.tag || '').trim().slice(0, 30) || undefined,
    sort: String(req.query.sort || ''),
    limit: perPage,
    offset: (page - 1) * perPage
  };
  const rows = db.posts.all(filter);
  const total = db.posts.count(filter);
  const list = rows.map(p => ({
    ...p,
    content: undefined, // 列表不返回正文
    renderedExcerpt: md.plainText(p.excerpt || p.content, 120)
  }));
  res.json({
    list,
    pagination: {
      page,
      perPage,
      total,
      totalPages: Math.ceil(total / perPage) || 1
    }
  });
});

// GET /api/posts/:slug 文章详情
router.get('/posts/:slug', (req, res) => {
  const post = db.posts.bySlug(req.params.slug);
  if (!post || post.status !== 'published') {
    return res.status(404).json({ error: '文章不存在或未发布' });
  }
  db.posts.incrementView(post.id);
  const neighbors = db.posts.neighbors(post.id);
  res.json({
    post: {
      ...post,
      renderedContent: md.render(post.content),
      view_count: post.view_count + 1
    },
    neighbors: {
      prev: neighbors.prev ? { slug: neighbors.prev.slug, title: neighbors.prev.title } : null,
      next: neighbors.next ? { slug: neighbors.next.slug, title: neighbors.next.title } : null
    }
  });
});

// GET /api/categories
router.get('/categories', (req, res) => {
  const list = db.categories.all().map(c => ({
    id: c.id, name: c.name, slug: c.slug, count: c.post_count
  }));
  res.json({ list });
});

// GET /api/tags
router.get('/tags', (req, res) => {
  const list = db.tags.all().map(t => ({ name: t.name, count: t.post_count }));
  res.json({ list });
});

// GET /api/search 聚合搜索建议
router.get('/search', (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 40);
  if (!q) return res.json({ list: [] });
  const rows = db.posts.all({ status: 'published', search: q, limit: 8 });
  res.json({ list: rows.map(p => ({ slug: p.slug, title: p.title, excerpt: p.excerpt })) });
});

module.exports = router;
