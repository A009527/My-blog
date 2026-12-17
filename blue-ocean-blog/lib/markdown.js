'use strict';

/**
 * 轻量 Markdown 渲染器（服务端）。
 * 设计原则：先转义所有 HTML，再解析 Markdown；绝不执行任何用户脚本。
 * 支持：标题、段落、引用、有序/无序列表、代码块(带语言/复制按钮)、
 *       行内代码、粗体、斜体、删除线、链接(白名单)、图片、表格、分割线、Emoji。
 */

const { escapeHtml, safeUrl, inlineImageSrc } = require('./sanitize');

// 简单 Emoji 映射（海洋 + 通用）
const EMOJI = {
  ':ocean:': '🌊', ':wave:': '🌊', ':fish:': '🐟', ':jelly:': '🪼',
  ':whale:': '🐋', ':shell:': '🐚', ':moon:': '🌙', ':star:': '⭐',
  ':sun:': '☀️', ':drop:': '💧', ':anchor:': '⚓', ':heart:': '💙',
  ':smile:': '😊', ':thinking:': '🤔', ':tada:': '🎉', ':rocket:': '🚀'
};

function applyEmoji(text) {
  let out = text;
  for (const [k, v] of Object.entries(EMOJI)) {
    out = out.split(k).join(v);
  }
  return out;
}

/** 行内解析（输入必须是已转义的安全文本） */
function inline(s) {
  let t = s;
  // 行内代码（先处理，避免内部内容被其它规则替换）
  const codes = [];
  t = t.replace(/`([^`]+)`/g, (_, c) => {
    codes.push(`<code class="md-inline-code">${c}</code>`);
    return `\u0000CODE${codes.length - 1}\u0000`;
  });
  // 图片 ![alt](url)
  t = t.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt, url) => {
    const safe = inlineImageSrc(url);
    if (!safe) return escapeHtml(alt);
    return `<img class="md-img" src="${safe}" alt="${alt || '图片'}" loading="lazy">`;
  });
  // 链接 [text](url)
  t = t.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, url) => {
    const safe = safeUrl(url);
    if (!safe) return label;
    return `<a href="${safe}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  });
  // 粗体、斜体、删除线
  t = t.replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>');
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>');
  t = t.replace(/~~([^~]+)~~/g, '<del>$1</del>');
  // 还原行内代码
  t = t.replace(/\u0000CODE(\d+)\u0000/g, (_, i) => codes[Number(i)]);
  return applyEmoji(t);
}

/** 代码块渲染为带语言标签与复制按钮的结构 */
function renderCodeBlock(code, lang) {
  const language = (lang || 'text').trim().slice(0, 24) || 'text';
  const escaped = escapeHtml(code);
  const lines = escaped.split('\n');
  const numbered = lines.map((ln, i) => `<span class="code-line"><span class="code-ln">${i + 1}</span><span class="code-txt">${ln || ' '}</span></span>`).join('\n');
  return `<div class="code-block" data-lang="${escapeHtml(language)}">
  <div class="code-head">
    <span class="code-lang">${escapeHtml(language)}</span>
    <button type="button" class="code-copy" data-copy aria-label="复制代码">复制</button>
  </div>
  <pre><code class="language-${escapeHtml(language)}">${numbered}</code></pre>
</div>`;
}

/**
 * 渲染 Markdown 为安全 HTML。
 * @param {string} md 原始 Markdown
 * @param {object} opts { lineNumbers:boolean }
 */
function render(md, opts = {}) {
  const src = String(md == null ? '' : md).replace(/\r\n?/g, '\n');

  // 1) 先抽出代码块，用占位符替代，避免内部内容被 markdown 规则误伤
  const codeBlocks = [];
  const fenced = src.replace(/```([\w+-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
    codeBlocks.push(renderCodeBlock(code.replace(/\n$/, ''), lang));
    return `\u0000CB${codeBlocks.length - 1}\u0000`;
  });

  // 2) 转义整段文本
  let out = escapeHtml(fenced);
  const lines = out.split('\n');
  const result = [];
  let inList = null; // 'ul' | 'ol'
  let paragraph = [];

  const flushParagraph = () => {
    if (paragraph.length) {
      result.push(`<p>${inline(paragraph.join(' '))}</p>`);
      paragraph = [];
    }
  };
  const closeList = () => {
    if (inList) { result.push(`</${inList}>`); inList = null; }
  };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = raw.trim();

    // 代码块占位
    const cb = line.match(/^\u0000CB(\d+)\u0000$/);
    if (cb) {
      flushParagraph(); closeList();
      result.push(codeBlocks[Number(cb[1])]);
      continue;
    }
    // 空行
    if (!line) { flushParagraph(); closeList(); continue; }
    // 分割线
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) {
      flushParagraph(); closeList();
      result.push('<hr class="md-hr">');
      continue;
    }
    // 标题
    const h = line.match(/^(#{1,6})\s+(.+)$/);
    if (h) {
      flushParagraph(); closeList();
      const level = Math.min(6, h[1].length);
      result.push(`<h${level} class="md-h md-h${level}">${inline(h[2])}</h${level}>`);
      continue;
    }
    // 引用（支持连续多行）
    if (/^&gt;/.test(line)) {
      flushParagraph(); closeList();
      const quote = [];
      while (i < lines.length && /^\s*&gt;/.test(lines[i])) {
        quote.push(lines[i].trim().replace(/^&gt;\s?/, ''));
        i++;
      }
      i--;
      result.push(`<blockquote class="md-quote">${inline(quote.join(' '))}</blockquote>`);
      continue;
    }
    // 表格：检测当前行含 | 且下一行是分隔行
    if (line.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:-]*\|[\s|:-]*$/.test(lines[i + 1]) && lines[i + 1].includes('-')) {
      flushParagraph(); closeList();
      const header = splitTableRow(line);
      i += 2; // 跳过表头与分隔行
      const body = [];
      while (i < lines.length && lines[i].trim().includes('|')) {
        body.push(splitTableRow(lines[i].trim()));
        i++;
      }
      i--;
      let tbl = '<div class="md-table-wrap"><table class="md-table"><thead><tr>';
      header.forEach(c => { tbl += `<th>${inline(c)}</th>`; });
      tbl += '</tr></thead><tbody>';
      body.forEach(row => {
        tbl += '<tr>';
        header.forEach((_, idx) => { tbl += `<td>${inline(row[idx] || '')}</td>`; });
        tbl += '</tr>';
      });
      tbl += '</tbody></table></div>';
      result.push(tbl);
      continue;
    }
    // 无序列表
    const ul = line.match(/^[-*+]\s+(.+)$/);
    if (ul) {
      flushParagraph();
      if (inList !== 'ul') { closeList(); result.push('<ul class="md-ul">'); inList = 'ul'; }
      result.push(`<li>${inline(ul[1])}</li>`);
      continue;
    }
    // 有序列表
    const ol = line.match(/^\d+\.\s+(.+)$/);
    if (ol) {
      flushParagraph();
      if (inList !== 'ol') { closeList(); result.push('<ol class="md-ol">'); inList = 'ol'; }
      result.push(`<li>${inline(ol[1])}</li>`);
      continue;
    }
    // 普通段落
    paragraph.push(line);
  }
  flushParagraph(); closeList();

  return result.join('\n');
}

function splitTableRow(line) {
  return line.replace(/^\||\|$/g, '').split('|').map(s => s.trim());
}

/** 提取纯文本摘要（去除 markdown 标记） */
function plainText(md, maxLen = 140) {
  let t = String(md || '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^[#>\-\d.\s]+/gm, '')
    .replace(/[\*~_]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (t.length > maxLen) t = t.slice(0, maxLen) + '…';
  return t;
}

module.exports = { render, renderCodeBlock, plainText, inline, EMOJI };
