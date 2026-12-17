'use strict';

/**
 * 数据持久化层：基于 Node.js 内置 node:sqlite，零原生编译依赖。
 * 负责建表、默认设置、示例文章种子数据，以及所有数据访问对象（DAO）。
 */

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = eval('require')('node:sqlite');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_PATH = process.env.DB_PATH || (process.env.LAMBDA_TASK_ROOT ? '/tmp/blog.db' : path.join(DATA_DIR, 'blog.db'));
try { fs.mkdirSync(path.dirname(DB_PATH), { recursive: true }); } catch (e) {}

try {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
} catch (e) {
  // 无服务器环境文件系统只读，忽略
}

const db = new DatabaseSync(DB_PATH);
// 无服务器环境不用 WAL，保证数据库是单一文件便于持久化
db.exec(process.env.LAMBDA_TASK_ROOT ? 'PRAGMA journal_mode = DELETE;' : 'PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

/* ------------------------------------------------------------------ *
 * 建表
 * ------------------------------------------------------------------ */
db.exec(`
CREATE TABLE IF NOT EXISTS posts (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  slug           TEXT NOT NULL UNIQUE,
  title          TEXT NOT NULL,
  excerpt        TEXT NOT NULL DEFAULT '',
  cover          TEXT NOT NULL DEFAULT '',
  category_id    INTEGER,
  tags           TEXT NOT NULL DEFAULT '[]',
  content        TEXT NOT NULL DEFAULT '',
  status         TEXT NOT NULL DEFAULT 'draft',
  pinned         INTEGER NOT NULL DEFAULT 0,
  view_count     INTEGER NOT NULL DEFAULT 0,
  reading_minutes INTEGER NOT NULL DEFAULT 1,
  published_at   TEXT,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL,
  FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS categories (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL UNIQUE,
  slug       TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tags (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS media (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  filename      TEXT NOT NULL UNIQUE,
  original_name TEXT NOT NULL,
  mimetype      TEXT NOT NULL,
  size          INTEGER NOT NULL,
  path          TEXT NOT NULL,
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_seen  TEXT NOT NULL
);
`);

/* ------------------------------------------------------------------ *
 * 默认设置
 * ------------------------------------------------------------------ */
const DEFAULT_SETTINGS = {
  site: {
    name: '深蓝手记',
    subtitle: '在海平面以下，记录时间与光',
    siteStartTime: '2026-01-01T00:00:00+08:00',
    defaultTheme: 'deep',
    perPage: 6
  },
  about: {
    name: '林屿',
    role: '独立开发者 / 海洋观察者',
    city: '中国 · 厦门',
    bio: '住在海边的人，习惯把时间交给潮汐。白天写代码，夜里记录海的声音。这里存放我的观察、随笔与一些不成体系的技术笔记。',
    skills: ['JavaScript', 'Node.js', '摄影', '海洋生态', '写作'],
    avatar: '',
    socials: [
      { label: 'GitHub', url: 'https://github.com/' },
      { label: '邮箱', url: 'mailto:hello@example.com' }
    ]
  },
  effects: {
    fireworks: true,
    cursorGlow: true,
    bgIntensity: 1
  }
};

function now() {
  return new Date().toISOString();
}

function setSetting(key, value) {
  db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
    .run(key, JSON.stringify(value));
}

function getSetting(key, fallback) {
  const row = db.prepare('SELECT value FROM settings WHERE key=?').get(key);
  if (!row) return fallback;
  try { return JSON.parse(row.value); } catch { return fallback; }
}

/** 首次启动时写入默认设置与示例数据 */
function seedIfEmpty() {
  const postCount = db.prepare('SELECT COUNT(*) AS n FROM posts').get().n;
  if (postCount > 0) return;

  setSetting('site', DEFAULT_SETTINGS.site);
  setSetting('about', DEFAULT_SETTINGS.about);
  setSetting('effects', DEFAULT_SETTINGS.effects);

  // 分类
  const catNames = [
    { name: '海洋观察', slug: 'ocean-notes' },
    { name: '旅行随笔', slug: 'travel' },
    { name: '技术笔记', slug: 'tech' }
  ];
  const catIds = {};
  for (const c of catNames) {
    const exist = db.prepare('SELECT id FROM categories WHERE slug=?').get(c.slug);
    if (exist) { catIds[c.slug] = exist.id; continue; }
    const r = db.prepare('INSERT INTO categories(name,slug,created_at) VALUES(?,?,?)')
      .run(c.name, c.slug, now());
    catIds[c.slug] = Number(r.lastInsertRowid);
  }

  // 标签
  const tagNames = ['深海', '潮汐', '岛屿', '观察日记', '前端', '随笔', '摄影'];
  for (const name of tagNames) {
    db.prepare('INSERT OR IGNORE INTO tags(name,created_at) VALUES(?,?)').run(name, now());
  }

  // 示例文章
  const samples = [
    {
      slug: 'the-blue-below',
      title: '海平面以下的第一封信',
      excerpt: '当我第一次把耳朵贴近海水，才发现沉默也有它的声部。关于潮汐、光，以及那些被蓝色折叠起来的时间。',
      cover: '',
      category_id: catIds['ocean-notes'],
      tags: ['深海', '观察日记', '潮汐'],
      status: 'published',
      pinned: 1,
      published_at: '2026-02-14T09:30:00+08:00',
      content: `# 海平面以下的第一封信

> 当我第一次把耳朵贴近海水，才发现沉默也有它的声部。

我一直觉得，海是有记忆的。它把每一场风暴、每一次月升，都折叠进层层叠叠的蓝里。

## 关于光

阳光沉入水中之后，会先失去红色，再失去黄色，最后只剩下一种近乎纯粹的蓝。这个现象叫作**选择性吸收**。

\`\`\`js
// 计算海水对光的衰减（示意）
function attenuate(intensity, depth, coefficient) {
  return intensity * Math.exp(-coefficient * depth);
}

console.log(attenuate(1, 30, 0.04)); // 深处的微光
\`\`\`

在三十米以下，红色早已消失。世界安静得只剩下呼吸。

## 关于潮汐

- 潮汐是月球引力写给海洋的信
- 每天两次涨落，从不失约
- 而我们在岸上，只看见它留下的痕迹

> 潮水退去的时候，礁石会露出它真实的样子。人也是。

如果你也听见了海，请在心里替我记下这一刻。🌊`
    },
    {
      slug: 'island-diary',
      title: '在无人的岛上，等一场日落',
      excerpt: '一座地图上几乎没有名字的小岛，三天两夜，一本书，和数不清的浪。旅行随笔：把时间浪费在美好的事情上。',
      cover: '',
      category_id: catIds['travel'],
      tags: ['岛屿', '随笔', '摄影'],
      status: 'published',
      pinned: 0,
      published_at: '2026-03-02T18:10:00+08:00',
      content: `# 在无人的岛上，等一场日落

船在下午四点靠岸。岛上没有信号，只有风、沙子，和一种被放大了很多倍的时间。

## 第一天

放下行李，我做的第一件事是沿着海岸线走。海水很浅，透明得像被稀释过的蓝墨水。

1. 捡一枚被磨圆的贝壳
2. 记下浪花的形状
3. 什么也不想

## 日落

> 太阳沉下去的那一刻，整片海像是被谁轻轻合上了眼睛。

我按下快门，但知道照片永远拍不出那种安静。有些东西只属于现场。

![海边的日落](/uploads/sunset.svg)

*夜晚的海，更适合想念。* 🌙`
    },
    {
      slug: 'canvas-breathing-ocean',
      title: '用 Canvas 画一片会呼吸的海',
      excerpt: '从零开始，用原生 Canvas 实现柔和的波浪、漂浮的气泡与缓慢移动的光柱。一份不含任何外部依赖的前端笔记。',
      cover: '',
      category_id: catIds['tech'],
      tags: ['前端', '深海', '观察日记'],
      status: 'published',
      pinned: 0,
      published_at: '2026-03-21T14:05:00+08:00',
      content: `# 用 Canvas 画一片会呼吸的海

背景动效的关键不是复杂，而是**克制**。我们要的是呼吸感，不是烟花。

## 波形叠加

用几条不同频率的正弦波叠加，就能得到自然的海面：

\`\`\`js
function wave(x, time) {
  return Math.sin(x * 0.01 + time * 0.001) * 20
       + Math.sin(x * 0.02 - time * 0.0007) * 10;
}
\`\`\`

## 粒子系统

气泡、海雪都可以抽象成粒子。每一帧更新位置，超出边界就重置：

- 位置：随机分布
- 速度：缓慢向上
- 透明度：随深度衰减

> 动效的终点是让人忘记它的存在。

\`\`\`css
.ocean-layer { pointer-events: none; opacity: .6; }
\`\`\`

这样一片海，就能源源不断地呼吸下去了。🐟`
    }
  ];

  const insertPost = db.prepare(`
    INSERT INTO posts(slug,title,excerpt,cover,category_id,tags,content,status,pinned,reading_minutes,published_at,created_at,updated_at)
    VALUES(@slug,@title,@excerpt,@cover,@category_id,@tags,@content,@status,@pinned,@reading_minutes,@published_at,@created_at,@updated_at)
  `);

  for (const s of samples) {
    const created = s.published_at;
    const contentLen = s.content.length;
    const minutes = Math.max(1, Math.round(contentLen / 400));
    insertPost.run({
      slug: s.slug,
      title: s.title,
      excerpt: s.excerpt,
      cover: s.cover,
      category_id: s.category_id,
      tags: JSON.stringify(s.tags),
      content: s.content,
      status: s.status,
      pinned: s.pinned,
      reading_minutes: minutes,
      published_at: s.published_at,
      created_at: created,
      updated_at: created
    });
  }
}

seedIfEmpty();

/* ------------------------------------------------------------------ *
 * 通用工具
 * ------------------------------------------------------------------ */
function toPost(row) {
  if (!row) return null;
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt,
    cover: row.cover,
    category_id: row.category_id,
    category: row.category_name || null,
    tags: safeParseArray(row.tags),
    content: row.content,
    status: row.status,
    pinned: !!row.pinned,
    view_count: row.view_count,
    reading_minutes: row.reading_minutes,
    published_at: row.published_at,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

function safeParseArray(str) {
  try {
    const v = JSON.parse(str);
    return Array.isArray(v) ? v : [];
  } catch { return []; }
}

const POST_SELECT = `SELECT p.*, c.name AS category_name
  FROM posts p LEFT JOIN categories c ON p.category_id = c.id`;

/* ------------------------------------------------------------------ *
 * 文章 DAO
 * ------------------------------------------------------------------ */
const posts = {
  all(filter = {}) {
    const where = [];
    const params = {};
    if (filter.status) { where.push('p.status = @status'); params.status = filter.status; }
    if (filter.category_id) { where.push('p.category_id = @category_id'); params.category_id = filter.category_id; }
    if (filter.search) {
      where.push('(p.title LIKE @kw OR p.excerpt LIKE @kw OR p.tags LIKE @kw)');
      params.kw = `%${filter.search}%`;
    }
    if (filter.tag) { where.push('p.tags LIKE @tag'); params.tag = `%\"${filter.tag}\"%`; }
    const wsql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    let order = 'p.pinned DESC, p.published_at DESC';
    if (filter.sort === 'views') order = 'p.view_count DESC, p.published_at DESC';
    if (filter.sort === 'oldest') order = 'p.published_at ASC';
    if (filter.sort === 'updated') order = 'p.updated_at DESC';
    let sql = `${POST_SELECT} ${wsql} ORDER BY ${order}`;
    const limit = Math.max(1, Math.min(100, Number(filter.limit) || 20));
    const offset = Math.max(0, Number(filter.offset) || 0);
    sql += ' LIMIT @limit OFFSET @offset';
    params.limit = limit; params.offset = offset;
    return db.prepare(sql).all(params).map(toPost);
  },

  count(filter = {}) {
    const where = [];
    const params = {};
    if (filter.status) { where.push('p.status = @status'); params.status = filter.status; }
    if (filter.category_id) { where.push('p.category_id = @category_id'); params.category_id = filter.category_id; }
    if (filter.search) {
      where.push('(p.title LIKE @kw OR p.excerpt LIKE @kw OR p.tags LIKE @kw)');
      params.kw = `%${filter.search}%`;
    }
    if (filter.tag) { where.push('p.tags LIKE @tag'); params.tag = `%\"${filter.tag}\"%`; }
    const wsql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    return db.prepare(`SELECT COUNT(*) AS n FROM posts p ${wsql}`).get(params).n;
  },

  byId(id) {
    return toPost(db.prepare(`${POST_SELECT} WHERE p.id=?`).get(id));
  },

  bySlug(slug) {
    return toPost(db.prepare(`${POST_SELECT} WHERE p.slug=?`).get(slug));
  },

  slugExists(slug, exceptId) {
    const row = db.prepare('SELECT id FROM posts WHERE slug=?').get(slug);
    return !!row && row.id !== exceptId;
  },

  create(data) {
    const t = now();
    const minutes = estimateMinutes(data.content);
    const r = db.prepare(`
      INSERT INTO posts(slug,title,excerpt,cover,category_id,tags,content,status,pinned,reading_minutes,published_at,created_at,updated_at)
      VALUES(@slug,@title,@excerpt,@cover,@category_id,@tags,@content,@status,@pinned,@reading_minutes,@published_at,@created_at,@updated_at)
    `).run({
      slug: data.slug,
      title: data.title,
      excerpt: data.excerpt || '',
      cover: data.cover || '',
      category_id: data.category_id || null,
      tags: JSON.stringify(data.tags || []),
      content: data.content || '',
      status: data.status || 'draft',
      pinned: data.pinned ? 1 : 0,
      reading_minutes: minutes,
      published_at: data.status === 'published' ? (data.published_at || t) : null,
      created_at: t,
      updated_at: t
    });
    return this.byId(Number(r.lastInsertRowid));
  },

  update(id, data) {
    const old = this.byId(id);
    if (!old) return null;
    const t = now();
    const status = data.status || old.status;
    const publishedAt = status === 'published'
      ? (old.published_at || data.published_at || t)
      : null;
    db.prepare(`
      UPDATE posts SET
        slug=@slug, title=@title, excerpt=@excerpt, cover=@cover,
        category_id=@category_id, tags=@tags, content=@content,
        status=@status, pinned=@pinned, reading_minutes=@reading_minutes,
        published_at=@published_at, updated_at=@updated_at
      WHERE id=@id
    `).run({
      id,
      slug: data.slug ?? old.slug,
      title: data.title ?? old.title,
      excerpt: data.excerpt ?? old.excerpt,
      cover: data.cover ?? old.cover,
      category_id: data.category_id !== undefined ? (data.category_id || null) : old.category_id,
      tags: JSON.stringify(data.tags ?? old.tags),
      content: data.content ?? old.content,
      status,
      pinned: (data.pinned !== undefined ? (data.pinned ? 1 : 0) : (old.pinned ? 1 : 0)),
      reading_minutes: estimateMinutes(data.content ?? old.content),
      published_at: publishedAt,
      updated_at: t
    });
    return this.byId(id);
  },

  remove(id) {
    return db.prepare('DELETE FROM posts WHERE id=?').run(id).changes > 0;
  },

  batchUpdate(ids, patch) {
    let changed = 0;
    for (const id of ids) {
      const p = this.byId(id);
      if (!p) continue;
      const data = { ...p, ...patch };
      this.update(id, data);
      changed++;
    }
    return changed;
  },

  incrementView(id) {
    db.prepare('UPDATE posts SET view_count = view_count + 1 WHERE id=?').run(id);
  },

  neighbors(id) {
    const prev = db.prepare(`SELECT id,slug,title FROM posts
      WHERE status='published' AND (published_at < (SELECT published_at FROM posts WHERE id=?) OR (published_at=(SELECT published_at FROM posts WHERE id=?) AND id < ?))
      ORDER BY published_at DESC, id DESC LIMIT 1`).get(id, id, id);
    const next = db.prepare(`SELECT id,slug,title FROM posts
      WHERE status='published' AND (published_at > (SELECT published_at FROM posts WHERE id=?) OR (published_at=(SELECT published_at FROM posts WHERE id=?) AND id > ?))
      ORDER BY published_at ASC, id ASC LIMIT 1`).get(id, id, id);
    return { prev: prev || null, next: next || null };
  },

  stats() {
    const total = db.prepare('SELECT COUNT(*) AS n FROM posts').get().n;
    const published = db.prepare("SELECT COUNT(*) AS n FROM posts WHERE status='published'").get().n;
    const drafts = total - published;
    const categories = db.prepare('SELECT COUNT(*) AS n FROM categories').get().n;
    return { total, published, drafts, categories };
  }
};

function estimateMinutes(content) {
  const len = String(content || '').replace(/\s/g, '').length;
  return Math.max(1, Math.round(len / 400));
}

/* ------------------------------------------------------------------ *
 * 分类 / 标签 DAO
 * ------------------------------------------------------------------ */
const categories = {
  all() {
    return db.prepare(`SELECT c.*, (SELECT COUNT(*) FROM posts p WHERE p.category_id=c.id) AS post_count
      FROM categories c ORDER BY c.id ASC`).all();
  },
  create(name, slug) {
    const r = db.prepare('INSERT INTO categories(name,slug,created_at) VALUES(?,?,?)').run(name, slug, now());
    return db.prepare('SELECT * FROM categories WHERE id=?').get(Number(r.lastInsertRowid));
  },
  rename(id, name, slug) {
    return db.prepare('UPDATE categories SET name=?, slug=? WHERE id=?').run(name, slug, id).changes > 0;
  },
  remove(id) {
    return db.prepare('DELETE FROM categories WHERE id=?').run(id).changes > 0;
  },
  usage(id) {
    return db.prepare('SELECT COUNT(*) AS n FROM posts WHERE category_id=?').get(id).n;
  }
};

const tags = {
  all() {
    return db.prepare(`SELECT t.*, (SELECT COUNT(*) FROM posts p WHERE p.tags LIKE '%"'||t.name||'"%') AS post_count
      FROM tags t ORDER BY t.id ASC`).all();
  },
  create(name) {
    const r = db.prepare('INSERT OR IGNORE INTO tags(name,created_at) VALUES(?,?)').run(name, now());
    return db.prepare('SELECT * FROM tags WHERE name=?').get(name);
  },
  rename(oldName, newName) {
    // 更新 tags 表
    db.prepare('UPDATE OR IGNORE tags SET name=? WHERE name=?').run(newName, oldName);
    // 同步所有文章中的标签名
    const rows = db.prepare('SELECT id, tags FROM posts').all();
    const upd = db.prepare('UPDATE posts SET tags=? WHERE id=?');
    for (const row of rows) {
      const arr = safeParseArray(row.tags);
      if (arr.includes(oldName)) {
        const next = arr.map(t => t === oldName ? newName : t);
        upd.run(JSON.stringify([...new Set(next)]), row.id);
      }
    }
    return true;
  },
  remove(name) {
    db.prepare('DELETE FROM tags WHERE name=?').run(name);
    const rows = db.prepare('SELECT id, tags FROM posts').all();
    const upd = db.prepare('UPDATE posts SET tags=? WHERE id=?');
    for (const row of rows) {
      const arr = safeParseArray(row.tags);
      if (arr.includes(name)) {
        upd.run(JSON.stringify(arr.filter(t => t !== name)), row.id);
      }
    }
    return true;
  },
  usage(name) {
    return db.prepare("SELECT COUNT(*) AS n FROM posts WHERE tags LIKE ?").get(`%"${name}"%`).n;
  }
};

/* ------------------------------------------------------------------ *
 * 媒体 DAO
 * ------------------------------------------------------------------ */
const media = {
  all() {
    return db.prepare('SELECT * FROM media ORDER BY id DESC').all();
  },
  add(file) {
    const r = db.prepare(`INSERT INTO media(filename,original_name,mimetype,size,path,created_at)
      VALUES(@filename,@original_name,@mimetype,@size,@path,@created_at)`).run(file);
    return db.prepare('SELECT * FROM media WHERE id=?').get(Number(r.lastInsertRowid));
  },
  remove(id) {
    const row = db.prepare('SELECT * FROM media WHERE id=?').get(id);
    if (row) db.prepare('DELETE FROM media WHERE id=?').run(id);
    return row || null;
  },
  byFilename(filename) {
    return db.prepare('SELECT * FROM media WHERE filename=?').get(filename);
  }
};

/* ------------------------------------------------------------------ *
 * 会话 DAO
 * ------------------------------------------------------------------ */
const sessions = {
  create(token, ttlMs) {
    const t = now();
    const exp = new Date(Date.now() + ttlMs).toISOString();
    db.prepare('INSERT INTO sessions(token,created_at,expires_at,last_seen) VALUES(?,?,?,?)')
      .run(token, t, exp, t);
  },
  get(token) {
    const row = db.prepare('SELECT * FROM sessions WHERE token=?').get(token);
    if (!row) return null;
    if (new Date(row.expires_at).getTime() < Date.now()) {
      db.prepare('DELETE FROM sessions WHERE token=?').run(token);
      return null;
    }
    return row;
  },
  touch(token) {
    db.prepare('UPDATE sessions SET last_seen=? WHERE token=?').run(now(), token);
  },
  remove(token) {
    db.prepare('DELETE FROM sessions WHERE token=?').run(token);
  },
  purge() {
    db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now());
  }
};

/* ------------------------------------------------------------------ *
 * 备份 / 恢复
 * ------------------------------------------------------------------ */
function exportAll() {
  return {
    version: 1,
    exported_at: now(),
    settings: {
      site: getSetting('site', DEFAULT_SETTINGS.site),
      about: getSetting('about', DEFAULT_SETTINGS.about),
      effects: getSetting('effects', DEFAULT_SETTINGS.effects)
    },
    categories: db.prepare('SELECT * FROM categories').all(),
    tags: db.prepare('SELECT * FROM tags').all(),
    posts: db.prepare('SELECT * FROM posts').all()
  };
}

function importAll(payload) {
  if (!payload || typeof payload !== 'object') throw new Error('无效的备份文件');
  if (!Array.isArray(payload.posts) || !Array.isArray(payload.categories)) {
    throw new Error('备份文件格式不正确');
  }
  const doImport = db.exec;
  // 在事务中替换数据
  db.exec('BEGIN');
  try {
    db.exec('DELETE FROM posts; DELETE FROM categories; DELETE FROM tags;');
    const insCat = db.prepare('INSERT INTO categories(id,name,slug,created_at) VALUES(@id,@name,@slug,@created_at)');
    for (const c of payload.categories) {
      insCat.run({ id: c.id, name: c.name, slug: c.slug, created_at: c.created_at || now() });
    }
    const insTag = db.prepare('INSERT INTO tags(id,name,created_at) VALUES(@id,@name,@created_at)');
    for (const t of (payload.tags || [])) {
      insTag.run({ id: t.id, name: t.name, created_at: t.created_at || now() });
    }
    const insPost = db.prepare(`
      INSERT INTO posts(id,slug,title,excerpt,cover,category_id,tags,content,status,pinned,view_count,reading_minutes,published_at,created_at,updated_at)
      VALUES(@id,@slug,@title,@excerpt,@cover,@category_id,@tags,@content,@status,@pinned,@view_count,@reading_minutes,@published_at,@created_at,@updated_at)
    `);
    for (const p of payload.posts) {
      insPost.run({
        id: p.id, slug: p.slug, title: p.title, excerpt: p.excerpt || '',
        cover: p.cover || '', category_id: p.category_id || null,
        tags: typeof p.tags === 'string' ? p.tags : JSON.stringify(p.tags || []),
        content: p.content || '', status: p.status || 'draft', pinned: p.pinned ? 1 : 0,
        view_count: p.view_count || 0, reading_minutes: p.reading_minutes || 1,
        published_at: p.published_at || null, created_at: p.created_at || now(), updated_at: p.updated_at || now()
      });
    }
    if (payload.settings) {
      if (payload.settings.site) setSetting('site', payload.settings.site);
      if (payload.settings.about) setSetting('about', payload.settings.about);
      if (payload.settings.effects) setSetting('effects', payload.settings.effects);
    }
    db.exec('COMMIT');
    return true;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

module.exports = {
  db,
  now,
  getSetting,
  setSetting,
  DEFAULT_SETTINGS,
  posts,
  categories,
  tags,
  media,
  sessions,
  exportAll,
  importAll,
  safeParseArray,
  DB_PATH
};
