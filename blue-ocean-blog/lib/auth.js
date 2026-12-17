'use strict';

/** 后台会话鉴权中间件 */

const crypto = require('node:crypto');
const { sessions } = require('./db');

const COOKIE_NAME = 'ocean_admin';
const TTL_MS = 1000 * 60 * 60 * 12; // 12 小时

function getPassword() {
  const pwd = process.env.ADMIN_PASSWORD;
  if (pwd) return pwd;
  // 未设置环境变量时，使用随机密码并打印一次，避免写死明文密码到源码
  if (!getPassword._generated) {
    getPassword._generated = crypto.randomBytes(9).toString('base64url');
    console.warn('[安全提示] 未设置 ADMIN_PASSWORD，已生成临时管理员密码:', getPassword._generated);
    console.warn('[安全提示] 生产环境请通过环境变量 ADMIN_PASSWORD 设置固定密码。');
  }
  return getPassword._generated;
}

function verifyPassword(input) {
  const pwd = getPassword();
  const a = Buffer.from(String(input || ''));
  const b = Buffer.from(pwd);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function createSession(res) {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.create(token, TTL_MS);
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: TTL_MS,
    path: '/'
  });
  return token;
}

function destroySession(req, res) {
  const token = readToken(req);
  if (token) sessions.remove(token);
  res.clearCookie(COOKIE_NAME, { path: '/' });
}

/** 校验后台接口登录状态 */
function readToken(req) {
  const h = req.headers && req.headers.authorization;
  if (h && h.startsWith('Bearer ')) return h.slice(7).trim();
  return req.cookies ? req.cookies[COOKIE_NAME] : null;
}

function requireAuth(req, res, next) {
  const token = readToken(req);
  const session = token ? sessions.get(token) : null;
  if (!session) {
    return res.status(401).json({ error: '未登录或会话已过期' });
  }
  sessions.touch(token);
  req.session = session;
  next();
}

function isAuthenticated(req) {
  const token = readToken(req);
  return !!(token && sessions.get(token));
}

function lastLogin(req) {
  const token = readToken(req);
  const session = token ? sessions.get(token) : null;
  return session ? session.last_seen : null;
}

module.exports = {
  COOKIE_NAME,
  getPassword,
  verifyPassword,
  createSession,
  destroySession,
  requireAuth,
  isAuthenticated,
  lastLogin
};
