'use strict';

/**
 * 内容安全工具：HTML 转义、URL 白名单、slug 生成。
 * 所有用户提交内容在存入或输出前都必须经过这里。
 */

/** HTML 实体转义，防止存储型 XSS */
function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 去除控制字符，保留常规换行 */
function cleanText(str) {
  return String(str == null ? '' : str)
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
}

/** URL 安全校验：只允许 http/https/mailto/相对路径/data:image */
function safeUrl(url) {
  const u = String(url || '').trim();
  if (!u) return '';
  if (/^(https?:\/\/)/i.test(u)) return u;
  if (/^mailto:/i.test(u)) return u;
  if (/^data:image\/(png|jpeg|jpg|gif|webp);base64,/i.test(u)) return u;
  if (/^\/(?!\/)/.test(u)) return u; // 以单个 / 开头的站内相对路径
  if (/^#/.test(u)) return u;
  return ''; // 拦截 javascript:、vbscript: 等危险协议
}

/** 生成 URL 友好的 slug；中文回退为拼音式时间戳 */
function makeSlug(input) {
  let s = cleanText(input).toLowerCase().trim();
  s = s
    .replace(/['"“”‘’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!s) s = 'post-' + Date.now().toString(36);
  return s.slice(0, 80);
}

/** 确保 slug 唯一 */
function uniqueSlug(base, existsFn) {
  let slug = makeSlug(base);
  let i = 2;
  while (existsFn(slug)) {
    slug = `${makeSlug(base)}-${i++}`;
  }
  return slug;
}

/** 标签白名单清洗：去空白、去重、限长 */
function cleanTags(arr) {
  if (!Array.isArray(arr)) return [];
  const seen = new Set();
  const out = [];
  for (const t of arr) {
    const name = cleanText(t).trim().slice(0, 24);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    out.push(name);
    if (out.length >= 20) break;
  }
  return out;
}

/** 安全文件名：只保留白名单扩展名 */
const ALLOWED_MIME = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif'
};

function extForMime(mime) {
  return ALLOWED_MIME[String(mime || '').toLowerCase()] || null;
}

/** 内联图片标记 -> 生成 SVG 占位（无外部图片依赖） */
function inlineImageSrc(src) {
  if (src && src.startsWith('__inline__:')) {
    const key = src.slice('__inline__:'.length);
    return `/assets/placeholder.svg?t=${encodeURIComponent(key)}`;
  }
  return safeUrl(src);
}

module.exports = {
  escapeHtml,
  cleanText,
  safeUrl,
  makeSlug,
  uniqueSlug,
  cleanTags,
  extForMime,
  inlineImageSrc,
  ALLOWED_MIME
};
