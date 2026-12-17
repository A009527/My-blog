'use strict';

/**
 * 深蓝手记 - 博客系统主入口
 * 启动：ADMIN_PASSWORD=你的密码 npm start
 */

const express = require('express');
const cookieParser = require('cookie-parser');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');

const db = require('./lib/db');
const auth = require('./lib/auth');
const publicApi = require('./routes/public');
const adminApi = require('./routes/admin');
const { extForMime } = require('./lib/sanitize');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

const PUBLIC_DIR = path.join(__dirname, 'public');
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(PUBLIC_DIR, 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

app.disable('x-powered-by');

// 允许前台（GitHub Pages）跨域调用 API
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
app.use(cookieParser());
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: false, limit: '2mb' }));

// 静态资源（前台、后台、上传文件）
app.use(express.static(PUBLIC_DIR, { index: false, maxAge: 0 }));

// 上传接口：登录鉴权 + 类型/大小白名单 + 安全重命名
app.post('/api/upload', auth.requireAuth, (req, res) => {
  const { dataUrl, filename } = req.body || {};
  if (typeof dataUrl !== 'string') return res.status(400).json({ error: '缺少文件内容' });
  const m = dataUrl.match(/^data:([^;]+);base64,([\s\S]+)$/);
  if (!m) return res.status(400).json({ error: '文件格式不正确' });
  const mime = m[1].toLowerCase();
  const ext = extForMime(mime);
  if (!ext) return res.status(400).json({ error: '仅支持 PNG/JPG/WebP/GIF 图片' });
  const buffer = Buffer.from(m[2], 'base64');
  const MAX = 10 * 1024 * 1024; // 10MB
  if (buffer.length > MAX) return res.status(400).json({ error: '文件不能超过 10MB' });
  const safeName = crypto.randomBytes(16).toString('hex') + ext;
  const dest = path.join(UPLOAD_DIR, safeName);
  fs.writeFileSync(dest, buffer);
  const record = db.media.add({
    filename: safeName,
    original_name: String(filename || 'upload').slice(0, 120),
    mimetype: mime,
    size: buffer.length,
    path: `/uploads/${safeName}`,
    created_at: db.now()
  });
  res.json({ ok: true, file: record });
});

// 路由：公开 API 与后台 API
app.use('/api', publicApi);
app.use('/api/admin', adminApi);

// 后台页面鉴权：未登录访问 /admin 时返回登录页（由前端判断跳转）
app.get('/admin', (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'admin.html'));
});

// SPA 回退：前台页面
app.get('/', (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

// 定时清理过期会话
setInterval(() => db.sessions.purge(), 1000 * 60 * 60).unref();

if (require.main === module) app.listen(PORT, () => {
  console.log(`\n🌊 深蓝手记已启动`);
  console.log(`   前台: http://localhost:${PORT}/`);
  console.log(`   后台: http://localhost:${PORT}/admin`);
  console.log(`   数据: ${db.DB_PATH}\n`);
});

module.exports = app;
