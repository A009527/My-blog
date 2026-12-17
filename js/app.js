/* ============================================================
   深蓝手记 · 前台应用（Hash 路由 SPA）
   ============================================================ */
(function () {
  'use strict';

  const app = document.getElementById('app');
  const state = {
    settings: null,
    posts: [],
    pagination: { page: 1, totalPages: 1 },
    filter: { search: '', category: '', tag: '', sort: '' },
    currentRoute: null
  };

  /* ---------------- 工具 ---------------- */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  let toastTimer;
  function toast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
  }

  const API_BASE = (typeof window !== 'undefined' && window.__API_BASE__) || '';

  async function api(url, opts) {
    const r = await fetch(API_BASE + url, opts);
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || '请求失败');
    return r.json();
  }

  /* ---------------- 主题 ---------------- */
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme === 'light' ? 'light' : 'deep');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'light' ? '#eaf5fb' : '#041224');
    try { localStorage.setItem('ocean-theme', theme); } catch {}
  }

  function initTheme() {
    let theme;
    try { theme = localStorage.getItem('ocean-theme'); } catch {}
    if (!theme && state.settings) theme = state.settings.site.defaultTheme;
    applyTheme(theme || 'deep');

    document.getElementById('theme-toggle').addEventListener('click', () => {
      const cur = document.documentElement.getAttribute('data-theme');
      const next = cur === 'light' ? 'deep' : 'light';
      applyTheme(next);
      try { localStorage.setItem('ocean-theme', next); } catch {}
      toast(next === 'light' ? '已切换浅海蓝主题 ☀️' : '已切换深海蓝主题 🌊');
    });
  }

  /* ---------------- 运行时间 ---------------- */
  let startTime = null;
  let uptimePaused = false;

  function pad(n) { return String(n).padStart(2, '0'); }

  function calcUptime(start) {
    // 使用 Asia/Shanghai 时区的日历差值
    const now = new Date();
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
    });
    const parts = Object.fromEntries(fmt.formatToParts(now).map(p => [p.type, p.value]));
    const cur = new Date(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute, +parts.second);

    let sp = null;
    if (start) {
      const sf = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
      });
      const sd = new Date(start);
      if (!isNaN(sd.getTime())) {
        const spParts = Object.fromEntries(sf.formatToParts(sd).map(p => [p.type, p.value]));
        sp = new Date(+spParts.year, +spParts.month - 1, +spParts.day, +spParts.hour % 24, +spParts.minute, +spParts.second);
      }
    }
    if (!sp || sp > cur) return { y: 0, mo: 0, d: 0, h: 0, m: 0, s: 0 };

    let y = cur.getFullYear() - sp.getFullYear();
    let mo = cur.getMonth() - sp.getMonth();
    let d = cur.getDate() - sp.getDate();
    let h = cur.getHours() - sp.getHours();
    let m = cur.getMinutes() - sp.getMinutes();
    let s = cur.getSeconds() - sp.getSeconds();

    if (s < 0) { s += 60; m--; }
    if (m < 0) { m += 60; h--; }
    if (h < 0) { h += 24; d--; }
    if (d < 0) {
      const prevMonth = new Date(cur.getFullYear(), cur.getMonth(), 0).getDate();
      d += prevMonth; mo--;
    }
    if (mo < 0) { mo += 12; y--; }
    return { y, mo, d, h, m, s };
  }

  function tickUptime() {
    const el = document.getElementById('uptime');
    if (!el) return;
    if (uptimePaused) return;
    const t = calcUptime(startTime);
    el.textContent = `本网站已运行 ${t.y} 年 ${t.mo} 月 ${t.d} 天 ${t.h} 时 ${t.m} 分 ${t.s} 秒`;
  }

  function initUptime() {
    if (state.settings) startTime = state.settings.site.siteStartTime;
    tickUptime();
    setInterval(tickUptime, 1000);
    document.addEventListener('visibilitychange', () => {
      uptimePaused = document.hidden;
      if (!document.hidden) tickUptime();
    });
  }

  /* ---------------- 阅读进度条 / 返回顶部 ---------------- */
  function initScroll() {
    const bar = document.getElementById('reading-progress');
    const top = document.getElementById('back-to-top');
    function onScroll() {
      const h = document.documentElement.scrollHeight - window.innerHeight;
      const p = h > 0 ? (window.scrollY / h) * 100 : 0;
      bar.style.width = Math.min(100, Math.max(0, p)) + '%';
      if (window.scrollY > 400) top.classList.add('show');
      else top.classList.remove('show');
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    top.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  }

  /* ---------------- 代码复制（Clipboard API + 降级） ---------------- */
  function bindCodeCopy(root) {
    root.querySelectorAll('[data-copy]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const block = btn.closest('.code-block');
        const code = block ? block.querySelector('code') : null;
        if (!code) return;
        // 从带行号的 DOM 中提取纯文本
        const lines = [...code.querySelectorAll('.code-line')];
        const text = lines.length
          ? lines.map(l => l.querySelector('.code-txt')?.textContent || '').join('\n')
          : code.textContent;
        let ok = false;
        try {
          if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(text);
            ok = true;
          }
        } catch {}
        if (!ok) {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          try { ok = document.execCommand('copy'); } catch {}
          ta.remove();
        }
        if (ok) {
          const old = btn.textContent;
          btn.textContent = '已复制 ✓';
          btn.classList.add('ok');
          setTimeout(() => { btn.textContent = old; btn.classList.remove('ok'); }, 1600);
        } else {
          toast('复制失败，请手动选择代码');
        }
      });
    });
  }

  /* ---------------- 视图渲染 ---------------- */
  function portholeSVG() {
    const tpl = document.getElementById('tpl-porthole');
    return tpl ? tpl.innerHTML : '';
  }

  function renderHero() {
    const s = state.settings.site;
    return `<section class="hero">
      <div class="hero-inner">
        <div class="hero-porthole">${portholeSVG()}</div>
        <h1>${esc(s.name)}</h1>
        <p>${esc(s.subtitle)}</p>
        <div class="hero-actions">
          <a class="btn btn-primary" href="#/archive" data-link>开始阅读 →</a>
          <a class="btn btn-ghost" href="#/about" data-link>关于我</a>
        </div>
      </div>
    </section>`;
  }

  function coverHTML(post) {
    if (post.cover) {
      return `<img src="${esc(post.cover)}" alt="${esc(post.title)} 封面" loading="lazy">`;
    }
    return `<div class="cover-fallback">${portholeSVG()}</div>`;
  }

  function cardHTML(post, i) {
    const tags = (post.tags || []).slice(0, 3).map(t => `<span class="tag">#${esc(t)}</span>`).join('');
    const date = post.published_at ? new Date(post.published_at).toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' }) : '';
    return `<article class="post-card" data-slug="${esc(post.slug)}" tabindex="0" role="link" aria-label="阅读：${esc(post.title)}">
      <div class="card-cover">
        ${coverHTML(post)}
        <span class="card-num">NO.${String(i + 1).padStart(2, '0')}</span>
        ${post.pinned ? '<span class="card-pin">置顶</span>' : ''}
      </div>
      <div class="card-body">
        <h3 class="card-title">${esc(post.title)}</h3>
        <p class="card-excerpt">${esc(post.excerpt || post.renderedExcerpt || '')}</p>
        <div class="card-meta">
          <span>${date}</span><span>·</span>
          <span>⏱ ${post.reading_minutes} 分钟</span>
        </div>
        <div class="card-meta">${tags}</div>
      </div>
    </article>`;
  }

  function toolbarHTML(cats) {
    const catChips = (cats || []).map(c =>
      `<button class="chip ${state.filter.category == c.id ? 'active' : ''}" data-cat="${c.id}">${esc(c.name)}</button>`
    ).join('');
    return `<div class="toolbar">
      <div class="search-box">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4" stroke-linecap="round"/></svg>
        <input type="search" id="search-input" placeholder="搜索文章、标签…" value="${esc(state.filter.search)}" aria-label="搜索文章">
      </div>
      <div class="filter-chips">
        <button class="chip ${!state.filter.category ? 'active' : ''}" data-cat="">全部</button>
        ${catChips}
      </div>
    </div>`;
  }

  function paginationHTML() {
    const { page, totalPages } = state.pagination;
    if (totalPages <= 1) return '';
    let html = '<div class="pagination">';
    html += `<button class="page-btn" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''} aria-label="上一页">‹</button>`;
    for (let i = 1; i <= totalPostsPages(totalPages); i++) {
      html += `<button class="page-btn ${i === page ? 'active' : ''}" data-page="${i}">${i}</button>`;
    }
    html += `<button class="page-btn" data-page="${page + 1}" ${page >= totalPages ? 'disabled' : ''} aria-label="下一页">›</button>`;
    html += '</div>';
    return html;
  }

  function totalPostsPages(n) { return Math.min(n, 9); }

  async function renderHome() {
    app.innerHTML = renderHero() + `<section class="section wrap">
      <div class="section-head">
        <div>
          <h2 class="section-title">潮汐来信</h2>
          <p class="section-desc">一些关于海、时间与生活的记录</p>
        </div>
      </div>
      <div id="list-area"><div class="empty">加载中…</div></div>
    </section>`;
    await loadList();
  }

  async function loadList() {
    const area = document.getElementById('list-area');
    if (!area) return;
    const cats = state.categories || [];
    const q = new URLSearchParams();
    if (state.filter.search) q.set('search', state.filter.search);
    if (state.filter.category) q.set('category', state.filter.category);
    if (state.filter.tag) q.set('tag', state.filter.tag);
    if (state.filter.sort) q.set('sort', state.filter.sort);
    q.set('page', state.pagination.page);

    try {
      const data = await api('/api/posts?' + q.toString());
      state.posts = data.list;
      state.pagination = data.pagination;
      if (!data.list.length) {
        area.innerHTML = toolbarHTML(cats) + `<div class="empty">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 3v18M3 12h18" stroke-linecap="round"/><circle cx="12" cy="12" r="9"/></svg>
          <p>没有找到相关文章，换个关键词试试吧 🌊</p>
        </div>`;
        bindToolbar();
        return;
      }
      area.innerHTML = toolbarHTML(cats)
        + `<div class="post-grid">${data.list.map(cardHTML).join('')}</div>`
        + paginationHTML();
      bindToolbar();
      bindCards();
      bindPagination();
    } catch (e) {
      area.innerHTML = `<div class="empty">加载失败：${esc(e.message)}</div>`;
    }
  }

  function bindToolbar() {
    const input = document.getElementById('search-input');
    let timer;
    if (input) {
      input.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          state.filter.search = input.value.trim();
          state.pagination.page = 1;
          loadList();
        }, 300);
      });
    }
    document.querySelectorAll('[data-cat]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.filter.category = btn.dataset.cat;
        state.pagination.page = 1;
        loadList();
      });
    });
  }

  function bindCards() {
    document.querySelectorAll('.post-card').forEach(card => {
      const go = () => { location.hash = '#/post/' + encodeURIComponent(card.dataset.slug); };
      card.addEventListener('click', go);
      card.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
    });
  }

  function bindPagination() {
    document.querySelectorAll('[data-page]').forEach(btn => {
      btn.addEventListener('click', () => {
        const p = Number(btn.dataset.page);
        if (p < 1 || p > state.pagination.totalPages || btn.disabled) return;
        state.pagination.page = p;
        loadList();
        window.scrollTo({ top: 300, behavior: 'smooth' });
      });
    });
  }

  async function renderPost(slug) {
    app.innerHTML = `<section class="section wrap"><div class="empty">加载中…</div></section>`;
    try {
      const data = await api('/api/posts/' + encodeURIComponent(slug));
      const post = data.post;
      const nb = data.neighbors;
      const tags = (post.tags || []).map(t => `<span class="tag">#${esc(t)}</span>`).join(' ');
      const date = post.published_at ? new Date(post.published_at).toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' }) : '';
      const navHTML = `<div class="post-nav">
        ${nb.prev ? `<div class="post-nav-item" data-slug="${esc(nb.prev.slug)}"><small>← 上一篇</small><strong>${esc(nb.prev.title)}</strong></div>` : '<div></div>'}
        ${nb.next ? `<div class="post-nav-item next" data-slug="${esc(nb.next.slug)}"><small>下一篇 →</small><strong>${esc(nb.next.title)}</strong></div>` : '<div></div>'}
      </div>`;

      app.innerHTML = `<article class="post-view wrap">
        <header class="post-header">
          <div class="card-meta" style="justify-content:center">${post.category ? `<span class="tag">${esc(post.category)}</span>` : ''}</div>
          <h1>${esc(post.title)}</h1>
          <p class="post-lead">${esc(post.excerpt)}</p>
          <div class="post-meta-line">
            <span>📅 ${date}</span>
            <span>⏱ 约 ${post.reading_minutes} 分钟</span>
            <span>👁 ${post.view_count} 次阅读</span>
          </div>
        </header>
        ${post.cover ? `<div class="post-cover"><img src="${esc(post.cover)}" alt="${esc(post.title)} 封面"></div>` : ''}
        <div class="md-body">${post.renderedContent}</div>
        <div class="card-meta" style="justify-content:center;margin-bottom:20px">${tags}</div>
        ${navHTML}
        <div style="text-align:center;margin-top:30px"><a class="btn btn-ghost" href="#/" data-link>← 返回列表</a></div>
      </article>`;
      bindCodeCopy(app);
      document.querySelectorAll('.post-nav-item').forEach(el => {
        el.addEventListener('click', () => { location.hash = '#/post/' + encodeURIComponent(el.dataset.slug); window.scrollTo(0, 0); });
      });
      bindDataLinks();
    } catch (e) {
      app.innerHTML = `<section class="section wrap"><div class="empty">文章加载失败：${esc(e.message)}<br><a href="#/" data-link>返回首页</a></div></section>`;
      bindDataLinks();
    }
  }

  async function renderAbout() {
    const a = state.settings.about;
    const socials = (a.socials || []).map(s => {
      const isMail = String(s.url).startsWith('mailto:');
      return `<a class="social-link" href="${esc(s.url)}" ${isMail ? '' : 'target="_blank" rel="noopener noreferrer"'}>${esc(s.label)}</a>`;
    }).join('');
    const skills = (a.skills || []).map(s => `<span class="skill-item">${esc(s)}</span>`).join('');
    const avatar = a.avatar
      ? `<img src="${esc(a.avatar)}" alt="${esc(a.name)} 的头像">`
      : `<span class="avatar-letter">${esc((a.name || '蓝')[0])}</span>`;

    app.innerHTML = `<section class="section wrap">
      <div class="about-hero">
        <div class="avatar-ring"><div class="avatar-inner">${avatar}</div></div>
        <div class="about-info">
          <h1>你好，我是 ${esc(a.name)} 👋</h1>
          <p class="about-role">${esc(a.role)}</p>
          <p class="about-city">📍 ${esc(a.city)}</p>
          <p class="about-bio">${esc(a.bio)}</p>
          <div class="skill-cloud">${skills}</div>
          <div class="about-socials">${socials}</div>
        </div>
      </div>
      <div class="section-head" style="margin-top:20px">
        <div><h2 class="section-title">一些数字</h2></div>
      </div>
      <div class="post-grid" style="grid-template-columns:repeat(auto-fit,minmax(180px,1fr))">
        <div class="post-card" style="padding:24px;text-align:center"><div style="font-size:34px;font-weight:800;color:var(--accent)">${state.stats?.published || 0}</div><div class="section-desc">已发布文章</div></div>
        <div class="post-card" style="padding:24px;text-align:center"><div style="font-size:34px;font-weight:800;color:var(--accent)">${state.categories?.length || 0}</div><div class="section-desc">主题分类</div></div>
        <div class="post-card" style="padding:24px;text-align:center"><div style="font-size:34px;font-weight:800;color:var(--accent)">🌊</div><div class="section-desc">持续记录中</div></div>
      </div>
    </section>`;
    bindDataLinks();
  }

  async function renderArchive() {
    const cats = state.categories || [];
    const tags = state.tags || [];
    app.innerHTML = renderHero() + `<section class="section wrap">
      <div class="section-head"><div>
        <h2 class="section-title">全部文章</h2>
        <p class="section-desc">按分类与标签浏览所有记录</p>
      </div></div>
      <div class="toolbar">
        <div class="filter-chips">
          <button class="chip ${!state.filter.category ? 'active' : ''}" data-cat="">全部</button>
          ${cats.map(c => `<button class="chip ${state.filter.category == c.id ? 'active' : ''}" data-cat="${c.id}">${esc(c.name)}</button>`).join('')}
        </div>
        <div class="filter-chips">
          ${tags.slice(0, 12).map(t => `<button class="chip ${state.filter.tag === t.name ? 'active' : ''}" data-tag="${esc(t.name)}">#${esc(t.name)}</button>`).join('')}
        </div>
      </div>
      <div id="list-area"><div class="empty">加载中…</div></div>
    </section>`;
    document.querySelectorAll('[data-cat]').forEach(btn => btn.addEventListener('click', () => {
      state.filter.category = btn.dataset.cat; state.filter.tag = ''; state.pagination.page = 1;
      renderArchive();
    }));
    document.querySelectorAll('[data-tag]').forEach(btn => btn.addEventListener('click', () => {
      state.filter.tag = state.filter.tag === btn.dataset.tag ? '' : btn.dataset.tag;
      state.pagination.page = 1; renderArchive();
    }));
    await loadList();
  }

  /* ---------------- 路由 ---------------- */
  function parseHash() {
    const h = location.hash.replace(/^#\/?/, '');
    const [type, param] = h.split('/');
    return { type: type || 'home', param };
  }

  async function route() {
    const r = parseHash();
    state.currentRoute = r;
    window.scrollTo(0, 0);
    closeMenu();

    // 更新导航高亮
    document.querySelectorAll('.nav-link').forEach(a => {
      a.classList.toggle('active', a.getAttribute('href') === '#/' + (r.type === 'home' ? '' : r.type));
    });
    document.title = `${state.settings.site.name} · ${state.settings.site.subtitle}`;

    if (r.type === 'post' && r.param) {
      await renderPost(decodeURIComponent(r.param));
    } else if (r.type === 'about') {
      await renderAbout();
    } else if (r.type === 'archive') {
      await renderArchive();
    } else {
      await renderHome();
    }
  }

  function bindDataLinks() {
    document.querySelectorAll('[data-link]').forEach(a => {
      a.addEventListener('click', (e) => {
        e.preventDefault();
        closeMenu();
      });
    });
  }

  /* ---------------- 移动端菜单 ---------------- */
  function closeMenu() { document.getElementById('nav-links').classList.remove('open'); }
  function initMenu() {
    document.getElementById('menu-toggle').addEventListener('click', () => {
      document.getElementById('nav-links').classList.toggle('open');
    });
  }

  /* ---------------- 初始化 ---------------- */
  async function init() {
    try {
      state.settings = await api('/api/settings');
    } catch (e) {
      app.innerHTML = `<section class="section wrap"><div class="empty">站点加载失败：${esc(e.message)}<br>请确认服务已启动</div></section>`;
      return;
    }

    // 应用站点信息
    document.getElementById('brand-name').textContent = state.settings.site.name;
    document.getElementById('footer-text').textContent = `© 2026 ${state.settings.site.name} · ${state.settings.site.subtitle}`;

    // 特效设置
    if (window.OceanFX) {
      window.OceanFX.init();
      window.OceanFX.setFireworks(state.settings.effects.fireworks);
      window.OceanFX.setGlow(state.settings.effects.cursorGlow);
    }
    if (window.OceanBG) window.OceanBG.setIntensity(state.settings.effects.bgIntensity);

    initTheme();
    initUptime();
    initScroll();
    initMenu();

    // 预取分类、标签、统计用于归档/关于页
    try {
      const [cats, tags] = await Promise.all([api('/api/categories'), api('/api/tags')]);
      state.categories = cats.list;
      state.tags = tags.list;
      state.stats = { published: tags.list.reduce((s, t) => s + 0, 0) };
    } catch {}

    window.addEventListener('hashchange', route);
    bindDataLinks();
    await route();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
