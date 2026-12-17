/* ============================================================
   深蓝手记 · 后台管理应用
   ============================================================ */
(function () {
  'use strict';

  const API_BASE = (typeof window !== 'undefined' && window.__API_BASE__) || '';
  const $ = (s, root) => (root || document).querySelector(s);
  const $$ = (s, root) => [...(root || document).querySelectorAll(s)];

  const state = {
    settings: null,
    categories: [],
    tags: [],
    media: [],
    postsFilter: { search: '', status: '', category: '', sort: 'updated', page: 1, limit: 10 },
    editingId: null,
    draft: null,
    autosaveTimer: null,
    dirty: false,
    previewMode: 'split'
  };

  /* ---------------- 工具 ---------------- */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function fmtDate(s) {
    if (!s) return '—';
    const d = new Date(s);
    return isNaN(d.getTime()) ? '—' : d.toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  }
  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg; el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
  }
  async function api(url, opts) {
    opts = opts || {};
    if (opts.body && typeof opts.body !== 'string') {
      opts.headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
      opts.body = JSON.stringify(opts.body);
    }
    opts.headers = { ...(opts.headers || {}) };
    const __tk = localStorage.getItem('ocean_admin_token');
    if (__tk) opts.headers.Authorization = 'Bearer ' + __tk;
    const r = await fetch(API_BASE + url, opts);
    let data = {};
    try { data = await r.json(); } catch {}
    if (!r.ok) {
      if (r.status === 401) { showLogin(); throw new Error('会话已过期，请重新登录'); }
      throw new Error(data.error || '请求失败');
    }
    return data;
  }
  function setSaveState(kind, msg) {
    const el = $('#save-status');
    if (!el) return;
    el.className = 'save-status ' + (kind || '');
    el.textContent = msg || '';
  }

  /* ---------------- 弹窗 ---------------- */
  function modal({ title, body, onConfirm, confirmText = '确认', danger = false, onOpen }) {
    const root = $('#modal-root');
    root.innerHTML = `<div class="modal-mask" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="modal">
        <h2>${esc(title)}</h2>
        <div class="modal-body">${body}</div>
        <div class="modal-actions">
          <button class="btn btn-ghost" data-cancel>取消</button>
          <button class="btn btn-primary" data-ok style="${danger ? 'background:var(--status-danger);border-color:transparent' : ''}">${esc(confirmText)}</button>
        </div>
      </div>
    </div>`;
    const mask = $('.modal-mask', root);
    const close = () => { root.innerHTML = ''; document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    $('[data-cancel]', root).addEventListener('click', close);
    $('[data-ok]', root).addEventListener('click', async () => {
      const res = await onConfirm(root);
      if (res !== false) close();
    });
    mask.addEventListener('click', e => { if (e.target === mask) close(); });
    if (onOpen) onOpen(root);
    const first = $('.modal input, .modal textarea, [data-ok]', root);
    if (first) first.focus();
  }

  function confirmDanger(title, message, onConfirm) {
    modal({ title, body: `<p style="color:var(--text-secondary)">${esc(message)}</p>`, onConfirm: async () => { await onConfirm(); }, confirmText: '确认删除', danger: true });
  }

  /* ---------------- 主题 ---------------- */
  function initTheme() {
    let theme;
    try { theme = localStorage.getItem('ocean-theme'); } catch {}
    if (!theme && state.settings) theme = state.settings.site.defaultTheme;
    document.documentElement.setAttribute('data-theme', theme === 'light' ? 'light' : 'deep');
    const btn = $('#theme-toggle');
    if (btn && !btn._bound) {
      btn._bound = true;
      btn.addEventListener('click', () => {
        const cur = document.documentElement.getAttribute('data-theme');
        const next = cur === 'light' ? 'deep' : 'light';
        document.documentElement.setAttribute('data-theme', next);
        try { localStorage.setItem('ocean-theme', next); } catch {}
      });
    }
  }

  /* ---------------- 登录 ---------------- */
  function showLogin(msg) {
    $('#login-page').hidden = false;
    $('#admin-shell').hidden = true;
    if (msg) $('#login-error').textContent = msg;
    setTimeout(() => $('#pwd') && $('#pwd').focus(), 50);
  }
  function showShell() {
    $('#login-page').hidden = true;
    $('#admin-shell').hidden = false;
  }
  async function doLogin(e) {
    e.preventDefault();
    const pwd = $('#pwd').value;
    $('#login-error').textContent = '';
    try {
      const __login = await api('/api/admin/login', { method: 'POST', body: { password: pwd } });
      if (__login && __login.token) localStorage.setItem('ocean_admin_token', __login.token);
      await bootData();
      showShell();
      switchView('dashboard');
    } catch (err) { $('#login-error').textContent = err.message; }
  }
  async function doLogout() {
    try { await api('/api/admin/logout', { method: 'POST' }); } catch {}
    localStorage.removeItem('ocean_admin_token');
    showLogin();
  }

  /* ---------------- 数据预取 ---------------- */
  async function bootData() {
    const [settings, cats, tags, media] = await Promise.all([
      api('/api/admin/settings'), api('/api/admin/categories'), api('/api/admin/tags'), api('/api/admin/media')
    ]);
    state.settings = settings.site ? settings : settings.settings;
    state.categories = cats.list;
    state.tags = tags.list;
    state.media = media.list;
    initTheme();
  }

  /* ---------------- 视图切换 ---------------- */
  const VIEW_META = {
    dashboard: ['仪表盘', '欢迎回来，海的一切都在掌控之中'],
    posts: ['文章管理', '管理、筛选与批量操作所有文章'],
    editor: ['写文章', '用 Markdown 记录你的海洋'],
    media: ['媒体库', '上传与管理图片、GIF 动图'],
    taxonomy: ['分类与标签', '组织文章的分类与标签体系'],
    settings: ['站点设置', '博客信息、介绍与特效开关'],
    backup: ['数据备份', '导出与导入全部数据']
  };
  function switchView(view) {
    $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + view));
    $$('[data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === view));
    const meta = VIEW_META[view] || ['', ''];
    $('#view-title').textContent = meta[0];
    $('#view-subtitle').textContent = meta[1];
    window.scrollTo(0, 0);
    const renderers = { dashboard: renderDashboard, posts: renderPosts, editor: renderEditor, media: renderMedia, taxonomy: renderTaxonomy, settings: renderSettings, backup: renderBackup };
    if (renderers[view]) renderers[view]();
  }

  /* ---------------- 仪表盘 ---------------- */
  async function renderDashboard() {
    const el = $('#view-dashboard');
    el.innerHTML = `<div class="empty">加载中…</div>`;
    try {
      const [s, settings] = await Promise.all([api('/api/admin/dashboard'), api('/api/admin/settings')]);
      el.innerHTML = `
        <div class="stats-grid">
          <div class="stat-card panel" style="margin:0"><div style="font-size:13px;color:var(--muted)">文章总数</div><div style="font-size:38px;font-weight:800;color:var(--accent)">${s.stats.total}</div></div>
          <div class="stat-card panel" style="margin:0"><div style="font-size:13px;color:var(--muted)">已发布</div><div style="font-size:38px;font-weight:800;color:var(--status-ok)">${s.stats.published}</div></div>
          <div class="stat-card panel" style="margin:0"><div style="font-size:13px;color:var(--muted)">草稿</div><div style="font-size:38px;font-weight:800;color:var(--status-warn)">${s.stats.drafts}</div></div>
          <div class="stat-card panel" style="margin:0"><div style="font-size:13px;color:var(--muted)">分类数</div><div style="font-size:38px;font-weight:800;color:var(--ocean-accent)">${s.stats.categories}</div></div>
        </div>
        <div class="panel">
          <h3 class="panel-title">🌊 站点状态</h3>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:18px">
            <div><div style="color:var(--muted);font-size:13px">网站运行时长</div><div style="font-size:17px;font-weight:700;font-family:var(--font-mono);color:var(--accent)">${calcUptimeText((settings.site ? settings : settings.settings).site.siteStartTime)}</div></div>
            <div><div style="color:var(--muted);font-size:13px">最近登录</div><div style="font-size:15px">${fmtDate(s.lastLogin)}</div></div>
            <div><div style="color:var(--muted);font-size:13px">标签 / 媒体</div><div style="font-size:15px">${s.tags} / ${s.media}</div></div>
          </div>
        </div>
        <div class="panel">
          <h3 class="panel-title">🚀 快捷操作</h3>
          <div style="display:flex;gap:12px;flex-wrap:wrap">
            <button class="btn btn-primary" data-go="editor">✍️ 写一篇新文章</button>
            <button class="btn" data-go="media">🖼️ 上传媒体</button>
            <button class="btn" data-go="settings">⚙️ 站点设置</button>
            <a class="btn btn-ghost" href="/" target="_blank">👁 查看站点</a>
          </div>
        </div>`;
      $$('[data-go]', el).forEach(b => b.addEventListener('click', () => switchView(b.dataset.go)));
    } catch (e) { el.innerHTML = `<div class="empty">加载失败：${esc(e.message)}</div>`; }
  }
  function calcUptimeText(start) {
    if (!start) return '0 年 0 月 0 天 0 时 0 分 0 秒';
    const diff = Date.now() - new Date(start).getTime();
    if (diff < 0) return '0 年 0 月 0 天 0 时 0 分 0 秒';
    const d = Math.floor(diff / 86400000);
    const h = Math.floor(diff % 86400000 / 3600000);
    const m = Math.floor(diff % 3600000 / 60000);
    const sec = Math.floor(diff % 60000 / 1000);
    return `${Math.floor(d / 365)} 年 ${Math.floor((d % 365) / 30)} 月 ${d % 30} 天 ${h} 时 ${m} 分 ${sec} 秒`;
  }

  /* ---------------- 文章管理 ---------------- */
  async function renderPosts() {
    const el = $('#view-posts');
    const catOpts = state.categories.map(c => `<option value="${c.id}" ${state.postsFilter.category == c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
    el.innerHTML = `
      <div class="panel">
        <div class="filter-bar">
          <input type="search" id="post-search" placeholder="搜索标题 / 标签…" value="${esc(state.postsFilter.search)}">
          <select id="post-status"><option value="">全部状态</option><option value="published" ${state.postsFilter.status === 'published' ? 'selected' : ''}>已发布</option><option value="draft" ${state.postsFilter.status === 'draft' ? 'selected' : ''}>草稿</option></select>
          <select id="post-category"><option value="">全部分类</option>${catOpts}</select>
          <select id="post-sort">
            <option value="updated" ${state.postsFilter.sort === 'updated' ? 'selected' : ''}>最近更新</option>
            <option value="views" ${state.postsFilter.sort === 'views' ? 'selected' : ''}>阅读最多</option>
            <option value="oldest" ${state.postsFilter.sort === 'oldest' ? 'selected' : ''}>最早发布</option>
          </select>
          <button class="btn btn-primary" id="new-post-btn">+ 新建文章</button>
        </div>
        <div id="posts-list"><div class="empty">加载中…</div></div>
      </div>`;
    $('#new-post-btn').addEventListener('click', () => { state.editingId = null; state.draft = blankDraft(); switchView('editor'); });
    let timer;
    $('#post-search').addEventListener('input', e => {
      clearTimeout(timer);
      timer = setTimeout(() => { state.postsFilter.search = e.target.value.trim(); state.postsFilter.page = 1; loadPostsList(); }, 300);
    });
    ['post-status', 'post-category', 'post-sort'].forEach(id => {
      $('#' + id).addEventListener('change', e => {
        const key = { 'post-status': 'status', 'post-category': 'category', 'post-sort': 'sort' }[id];
        state.postsFilter[key] = e.target.value; state.postsFilter.page = 1; loadPostsList();
      });
    });
    await loadPostsList();
  }

  async function loadPostsList() {
    const el = $('#posts-list');
    if (!el) return;
    const f = state.postsFilter;
    const q = new URLSearchParams({ page: f.page, limit: f.limit, sort: f.sort });
    if (f.search) q.set('search', f.search);
    if (f.status) q.set('status', f.status);
    if (f.category) q.set('category', f.category);
    try {
      const data = await api('/api/admin/posts?' + q.toString());
      if (!data.list.length) { el.innerHTML = `<div class="empty">没有匹配的文章</div>`; return; }
      const rows = data.list.map(p => `<tr>
        <td data-label="标题"><strong>${esc(p.title)}</strong>${p.pinned ? ' <span class="tag">置顶</span>' : ''}</td>
        <td data-label="分类">${esc(p.category || '未分类')}</td>
        <td data-label="状态"><span class="tag" style="color:${p.status === 'published' ? 'var(--status-ok)' : 'var(--status-warn)'}">${p.status === 'published' ? '已发布' : '草稿'}</span></td>
        <td data-label="阅读">${p.view_count}</td>
        <td data-label="更新">${fmtDate(p.updated_at)}</td>
        <td data-label="操作"><div style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="mini-btn" data-edit="${p.id}">编辑</button>
          <button class="mini-btn" data-toggle="${p.id}">${p.status === 'published' ? '下架' : '发布'}</button>
          <button class="mini-btn" data-pin="${p.id}">${p.pinned ? '取消置顶' : '置顶'}</button>
          <button class="mini-btn danger" data-del="${p.id}">删除</button>
        </div></td>
      </tr>`).join('');
      const totalPages = Math.ceil(data.pagination.total / f.limit) || 1;
      let pag = `<div class="pagination">`;
      pag += `<button class="page-btn" data-page="${f.page - 1}" ${f.page <= 1 ? 'disabled' : ''}>‹</button>`;
      for (let i = 1; i <= totalPages; i++) pag += `<button class="page-btn ${i === f.page ? 'active' : ''}" data-page="${i}">${i}</button>`;
      pag += `<button class="page-btn" data-page="${f.page + 1}" ${f.page >= totalPages ? 'disabled' : ''}>›</button></div>`;

      el.innerHTML = `<div class="batch-bar">
        <span>共 ${data.pagination.total} 篇文章（勾选见下方批量工具栏）</span>
        <button class="mini-btn" data-batch="publish">批量发布</button>
        <button class="mini-btn" data-batch="draft">转草稿</button>
        <button class="mini-btn danger" data-batch="delete">批量删除</button>
      </div>
      <div class="table-wrap"><table class="data-table">
        <thead><tr><th>标题</th><th>分类</th><th>状态</th><th>阅读</th><th>更新时间</th><th>操作</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>${pag}`;

      $$('[data-page]', el).forEach(b => b.addEventListener('click', () => {
        const p = Number(b.dataset.page);
        if (p < 1 || p > totalPages || b.disabled) return;
        f.page = p; loadPostsList();
      }));
      $$('[data-edit]', el).forEach(b => b.addEventListener('click', async () => {
        const d = await api('/api/admin/posts/' + b.dataset.edit);
        state.editingId = Number(b.dataset.edit); state.draft = d.post; switchView('editor');
      }));
      $$('[data-toggle]', el).forEach(b => b.addEventListener('click', async () => {
        const d = await api('/api/admin/posts/' + b.dataset.toggle);
        const next = d.post.status === 'published' ? 'draft' : 'published';
        await api('/api/admin/posts/' + b.dataset.toggle, { method: 'PUT', body: { ...d.post, status: next } });
        toast(next === 'published' ? '已发布' : '已转为草稿'); loadPostsList();
      }));
      $$('[data-pin]', el).forEach(b => b.addEventListener('click', async () => {
        const d = await api('/api/admin/posts/' + b.dataset.pin);
        await api('/api/admin/posts/' + b.dataset.pin, { method: 'PUT', body: { ...d.post, pinned: !d.post.pinned } });
        toast(d.post.pinned ? '已取消置顶' : '已置顶'); loadPostsList();
      }));
      $$('[data-del]', el).forEach(b => b.addEventListener('click', () => {
        confirmDanger('删除文章', '确定要删除这篇文章吗？此操作不可撤销。', async () => {
          await api('/api/admin/posts/' + b.dataset.del, { method: 'DELETE' });
          toast('已删除'); loadPostsList();
        });
      }));
      bindBatch(el);
    } catch (e) { el.innerHTML = `<div class="empty">加载失败：${esc(e.message)}</div>`; }
  }

  function bindBatch(el) {
    $$('[data-batch]', el).forEach(b => b.addEventListener('click', () => {
      const action = b.dataset.batch;
      const del = action === 'delete';
      modal({
        title: del ? '批量删除' : (action === 'publish' ? '批量发布' : '转草稿'),
        body: `<p style="color:var(--text-secondary);margin-bottom:12px">输入文章 ID（逗号分隔，可在前台 URL 或列表中查看）：</p>
          <input id="batch-ids" style="width:100%;min-height:44px;padding:10px;background:var(--background-2);border:1px solid var(--border);border-radius:10px;color:var(--text);font-size:16px" placeholder="例如：1,2,3">`,
        confirmText: del ? '删除' : '确定', danger: del,
        onConfirm: async (root) => {
          const ids = $('#batch-ids', root).value.split(',').map(s => Number(s.trim())).filter(Boolean);
          if (!ids.length) return false;
          const res = await api('/api/admin/posts/batch', { method: 'POST', body: { ids, action } });
          toast(`已处理 ${res.changed} 篇`); loadPostsList();
        }
      });
    }));
  }

  function blankDraft() {
    return { title: '', slug: '', excerpt: '', cover: '', category_id: null, tags: [], content: '', status: 'draft', pinned: false, published_at: null };
  }

  /* ---------------- 文章编辑器 ---------------- */
  const EMOJIS = ['🌊','🌊','🐟','🪼','🐋','🐚','🌙','⭐','☀️','💧','⚓','💙','😊','🤔','🎉','🚀','✨','🌴','🏝️','🔭','📖','✍️','🎨','🫧'];

  function renderEditor() {
    const el = $('#view-editor');
    const d = state.draft || blankDraft();
    const catOpts = state.categories.map(c => `<option value="${c.id}" ${d.category_id == c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
    el.innerHTML = `
      <div class="panel">
        <div class="form-grid">
          <div class="field full"><label>标题 *</label><input id="ed-title" value="${esc(d.title)}" placeholder="给文章起个名字"></div>
          <div class="field"><label>URL Slug</label><input id="ed-slug" value="${esc(d.slug)}" placeholder="留空自动生成"><span class="hint">前台地址：/post/你的slug</span></div>
          <div class="field"><label>分类</label><select id="ed-cat"><option value="">未分类</option>${catOpts}</select></div>
          <div class="field full"><label>摘要</label><textarea id="ed-excerpt" rows="2" placeholder="一句话介绍这篇文章">${esc(d.excerpt)}</textarea></div>
          <div class="field"><label>标签（逗号分隔）</label><input id="ed-tags" value="${esc((d.tags || []).join(', '))}" placeholder="深海, 随笔"><span class="hint">已有：${state.tags.slice(0, 8).map(t => esc(t.name)).join(' · ')}</span></div>
          <div class="field"><label>封面（点击选择媒体）</label>
            <div style="display:flex;gap:8px;align-items:center">
              <input id="ed-cover" value="${esc(d.cover)}" placeholder="/uploads/xxx.gif">
              <button class="mini-btn" id="ed-pick-cover">选择</button>
            </div>
          </div>
        </div>
      </div>
      <div class="panel">
        <div class="editor-wrap">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
            <div class="editor-toolbar" id="ed-toolbar" style="flex:1">
              <button class="tool-btn" data-cmd="h" title="标题">H</button>
              <button class="tool-btn" data-cmd="bold" title="加粗"><b>B</b></button>
              <button class="tool-btn" data-cmd="italic" title="斜体"><i>I</i></button>
              <button class="tool-btn" data-cmd="quote" title="引用">❝</button>
              <button class="tool-btn" data-cmd="ul" title="无序列表">•</button>
              <button class="tool-btn" data-cmd="ol" title="有序列表">1.</button>
              <button class="tool-btn" data-cmd="link" title="链接">🔗</button>
              <button class="tool-btn" data-cmd="image" title="图片">🖼️</button>
              <button class="tool-btn" data-cmd="gif" title="GIF 动图">🎞️</button>
              <button class="tool-btn" data-cmd="code" title="代码块">&lt;/&gt;</button>
              <button class="tool-btn" data-cmd="table" title="表格">▦</button>
              <button class="tool-btn" data-cmd="hr" title="分割线">―</button>
              <button class="tool-btn" data-cmd="emoji" title="表情">😊</button>
            </div>
            <div class="segment" id="ed-preview-seg">
              <button data-mode="split" class="${state.previewMode === 'split' ? 'active' : ''}">分屏</button>
              <button data-mode="write" class="${state.previewMode === 'write' ? 'active' : ''}">仅编辑</button>
              <button data-mode="preview" class="${state.previewMode === 'preview' ? 'active' : ''}">仅预览</button>
            </div>
          </div>
          <div class="editor-panes ${state.previewMode === 'split' ? '' : state.previewMode + '-only'}" id="ed-panes">
            <div class="editor-pane">
              <div class="editor-pane-title"><span>Markdown 正文</span></div>
              <textarea id="ed-content" placeholder="# 从这里开始写作…">${esc(d.content)}</textarea>
            </div>
            <div class="editor-pane">
              <div class="editor-pane-title"><span>实时预览</span></div>
              <div class="preview-body md-body" id="ed-preview"><div class="empty" style="padding:20px">预览将在这里显示</div></div>
            </div>
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:6px">
            <span class="save-status" id="save-status"></span>
            <div style="display:flex;gap:10px;flex-wrap:wrap">
              <button class="btn btn-ghost" id="ed-cancel">取消</button>
              <button class="btn" id="ed-save-draft">保存草稿</button>
              <button class="btn btn-primary" id="ed-publish">${d.status === 'published' ? '更新并发布' : '发布文章'}</button>
            </div>
          </div>
        </div>
      </div>`;

    const ta = $('#ed-content');
    bindEditorToolbar(ta);
    bindEditorPreview(ta);
    bindEditorAutosave();

    $('#ed-pick-cover').addEventListener('click', () => openMediaPicker(url => { $('#ed-cover').value = url; toast('封面已选择'); }));
    $$('#ed-preview-seg button').forEach(b => b.addEventListener('click', () => {
      state.previewMode = b.dataset.mode;
      $$('#ed-preview-seg button').forEach(x => x.classList.toggle('active', x === b));
      const panes = $('#ed-panes');
      panes.className = 'editor-panes ' + (state.previewMode === 'split' ? '' : state.previewMode + '-only');
    }));
    $('#ed-cancel').addEventListener('click', () => { if (!state.dirty || confirm('有未保存的内容，确定离开吗？')) { state.dirty = false; switchView('posts'); } });
    $('#ed-save-draft').addEventListener('click', () => saveEditor('draft'));
    $('#ed-publish').addEventListener('click', () => saveEditor('published'));
    state.dirty = false;
    setSaveState('', '');
    updatePreview();
  }

  function collectEditor() {
    return {
      title: $('#ed-title').value.trim(),
      slug: $('#ed-slug').value.trim(),
      excerpt: $('#ed-excerpt').value.trim(),
      cover: $('#ed-cover').value.trim(),
      category_id: Number($('#ed-cat').value) || null,
      tags: $('#ed-tags').value.split(/[,，]/).map(s => s.trim()).filter(Boolean),
      content: $('#ed-content').value,
      pinned: state.draft ? !!state.draft.pinned : false
    };
  }

  async function saveEditor(status) {
    const data = collectEditor();
    if (!data.title) { toast('请先填写标题'); $('#ed-title').focus(); return; }
    if (!data.slug && !data.excerpt) { /* slug 可自动生成 */ }
    if (!data.content.trim()) { toast('正文不能为空'); $('#ed-content').focus(); return; }
    setSaveState('saving', '保存中…');
    try {
      const payload = { ...data, status };
      const res = state.editingId
        ? await api('/api/admin/posts/' + state.editingId, { method: 'PUT', body: payload })
        : await api('/api/admin/posts', { method: 'POST', body: payload });
      state.editingId = res.post.id;
      state.draft = res.post;
      state.dirty = false;
      setSaveState('saved', '✓ 已保存');
      toast(status === 'published' ? '已发布 🎉' : '草稿已保存');
      await bootDataSoft();
    } catch (e) {
      setSaveState('error', '保存失败：' + e.message);
      toast('保存失败：' + e.message);
    }
  }

  async function bootDataSoft() {
    try {
      const [cats, tags] = await Promise.all([api('/api/admin/categories'), api('/api/admin/tags')]);
      state.categories = cats.list; state.tags = tags.list;
    } catch {}
  }

  function bindEditorAutosave() {
    const fields = ['#ed-title', '#ed-slug', '#ed-excerpt', '#ed-cover', '#ed-tags', '#ed-content'];
    fields.forEach(sel => {
      const el = $(sel);
      if (!el) return;
      el.addEventListener('input', () => {
        state.dirty = true;
        setSaveState('', '未保存的更改…');
        clearTimeout(state.autosaveTimer);
        state.autosaveTimer = setTimeout(() => autosaveDraft(), 5000);
      });
    });
    window.onbeforeunload = (e) => {
      if (state.dirty) { e.preventDefault(); e.returnValue = ''; }
    };
  }

  async function autosaveDraft() {
    if (!state.dirty) return;
    const data = collectEditor();
    if (!data.title && !data.content.trim()) return;
    setSaveState('saving', '自动保存中…');
    try {
      const payload = { ...data, status: 'draft' };
      const res = state.editingId
        ? await api('/api/admin/posts/' + state.editingId, { method: 'PUT', body: payload })
        : await api('/api/admin/posts', { method: 'POST', body: payload });
      state.editingId = res.post.id;
      state.draft = res.post;
      state.dirty = false;
      setSaveState('saved', '✓ 已自动保存');
    } catch (e) { setSaveState('error', '自动保存失败'); }
  }

  function bindEditorPreview(ta) {
    let timer;
    const update = () => { clearTimeout(timer); timer = setTimeout(updatePreview, 250); };
    ta.addEventListener('input', update);
  }
  async function updatePreview() {
    const ta = $('#ed-content');
    const preview = $('#ed-preview');
    if (!ta || !preview) return;
    if (!ta.value.trim()) { preview.innerHTML = `<div class="empty" style="padding:20px">预览将在这里显示</div>`; return; }
    try {
      const res = await api('/api/admin/preview', { method: 'POST', body: { content: ta.value } });
      preview.innerHTML = res.html;
      bindCodeCopyIn(preview);
    } catch (e) { preview.innerHTML = `<div class="empty">预览失败：${esc(e.message)}</div>`; }
  }

  function insertAtCursor(ta, text, caretBack) {
    const start = ta.selectionStart, end = ta.selectionEnd;
    ta.value = ta.value.slice(0, start) + text + ta.value.slice(end);
    const pos = start + text.length - (caretBack || 0);
    ta.focus();
    ta.setSelectionRange(pos, pos);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function bindEditorToolbar(ta) {
    $$('#ed-toolbar .tool-btn').forEach(btn => btn.addEventListener('click', (e) => {
      const cmd = btn.dataset.cmd;
      const sel = ta.value.slice(ta.selectionStart, ta.selectionEnd);
      switch (cmd) {
        case 'h': insertAtCursor(ta, '\n## ' + (sel || '小标题') + '\n'); break;
        case 'bold': insertAtCursor(ta, '**' + (sel || '加粗文字') + '**', 2); break;
        case 'italic': insertAtCursor(ta, '*' + (sel || '斜体') + '*', 1); break;
        case 'quote': insertAtCursor(ta, '\n> ' + (sel || '引用内容') + '\n'); break;
        case 'ul': insertAtCursor(ta, '\n- ' + (sel || '列表项') + '\n'); break;
        case 'ol': insertAtCursor(ta, '\n1. ' + (sel || '列表项') + '\n'); break;
        case 'link': insertAtCursor(ta, '[' + (sel || '链接文字') + '](https://)', 1); break;
        case 'image': openMediaPicker(url => insertAtCursor(ta, `\n![图片描述](${url})\n`)); break;
        case 'gif': openMediaPicker(url => insertAtCursor(ta, `\n![动图描述](${url})\n`)); break;
        case 'code':
          modal({
            title: '插入代码块',
            body: `<div class="field"><label>语言</label><select id="code-lang" style="width:100%;min-height:44px;padding:8px;background:var(--background-2);border:1px solid var(--border);border-radius:10px;color:var(--text)"><option>js</option><option>python</option><option>css</option><option>html</option><option>bash</option><option>json</option><option>text</option></select></div>
              <div class="field" style="margin-top:12px"><label>代码</label><textarea id="code-body" rows="6" style="width:100%;padding:10px;background:var(--background-2);border:1px solid var(--border);border-radius:10px;color:var(--text)">${sel || ''}</textarea></div>`,
            confirmText: '插入',
            onConfirm: (root) => {
              const lang = $('#code-lang', root).value;
              const code = $('#code-body', root).value;
              insertAtCursor(ta, `\n\`\`\`${lang}\n${code}\n\`\`\`\n`);
            }
          });
          break;
        case 'table': insertAtCursor(ta, '\n| 列1 | 列2 |\n| --- | --- |\n| 内容 | 内容 |\n'); break;
        case 'hr': insertAtCursor(ta, '\n---\n'); break;
        case 'emoji': {
          const rect = btn.getBoundingClientRect();
          const pop = document.createElement('div');
          pop.className = 'emoji-pop';
          pop.style.left = Math.min(rect.left, window.innerWidth - 240) + 'px';
          pop.style.top = (rect.bottom + 6) + 'px';
          pop.innerHTML = EMOJIS.map(em => `<button type="button">${em}</button>`).join('');
          document.body.appendChild(pop);
          $$('button', pop).forEach(b => b.addEventListener('click', () => { insertAtCursor(ta, b.textContent); pop.remove(); }));
          setTimeout(() => document.addEventListener('click', function h(ev) { if (!pop.contains(ev.target)) { pop.remove(); document.removeEventListener('click', h); } }), 0);
          break;
        }
      }
    }));
  }

  function bindCodeCopyIn(root) {
    $$('[data-copy]', root).forEach(btn => btn.addEventListener('click', async () => {
      const code = btn.closest('.code-block').querySelector('code');
      const lines = $$('.code-line', code);
      const text = lines.length ? lines.map(l => $('.code-txt', l).textContent).join('\n') : code.textContent;
      try { await navigator.clipboard.writeText(text); } catch {}
      const old = btn.textContent; btn.textContent = '已复制 ✓'; btn.classList.add('ok');
      setTimeout(() => { btn.textContent = old; btn.classList.remove('ok'); }, 1500);
    }));
  }

  /* ---------------- 媒体库 ---------------- */
  function openMediaPicker(onPick) {
    modal({
      title: '从媒体库选择',
      body: `<div id="picker-grid" class="media-grid">${state.media.length ? state.media.map(m => `<div class="media-item" data-url="${esc(m.path)}" style="cursor:pointer"><img src="${esc(m.path)}" alt="${esc(m.original_name)}"><div class="media-info"><div class="media-name">${esc(m.original_name)}</div></div></div>`).join('') : '<p style="color:var(--muted)">媒体库为空，请先上传</p>'}</div>`,
      confirmText: '关闭',
      onConfirm: () => {},
      onOpen: (root) => {
        $$('.media-item', root).forEach(item => item.addEventListener('click', () => { onPick(item.dataset.url); root.querySelector('[data-ok]').click(); }));
      }
    });
  }

  function renderMedia() {
    const el = $('#view-media');
    const items = state.media.map(m => `<div class="media-item">
      <img src="${esc(m.path)}" alt="${esc(m.original_name)}" loading="lazy">
      <button class="media-del" data-delmedia="${m.id}" aria-label="删除">✕</button>
      <div class="media-info"><div class="media-name" title="${esc(m.original_name)}">${esc(m.original_name)}</div><div>${(m.size / 1024).toFixed(1)} KB</div></div>
    </div>`).join('');
    el.innerHTML = `
      <div class="panel">
        <h3 class="panel-title">⬆️ 上传图片 / GIF</h3>
        <div class="upload-zone" id="upload-zone" tabindex="0" role="button">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 16V4M7 9l5-5 5 5" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" stroke-linecap="round"/></svg>
          <div>点击或拖拽上传 · PNG / JPG / WebP / GIF · 单文件 ≤ 10MB</div>
        </div>
        <input type="file" id="file-input" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden>
      </div>
      <div class="panel">
        <h3 class="panel-title">🖼️ 媒体库（${state.media.length}）</h3>
        <div class="media-grid">${items || '<p style="color:var(--muted)">暂无媒体文件</p>'}</div>
      </div>`;
    const fileInput = $('#file-input');
    $('#upload-zone').addEventListener('click', () => fileInput.click());
    $('#upload-zone').addEventListener('keydown', e => { if (e.key === 'Enter') fileInput.click(); });
    $('#upload-zone').addEventListener('dragover', e => { e.preventDefault(); });
    $('#upload-zone').addEventListener('drop', e => { e.preventDefault(); uploadFiles(e.dataTransfer.files); });
    fileInput.addEventListener('change', () => { uploadFiles(fileInput.files); fileInput.value = ''; });
    $$('[data-delmedia]', el).forEach(b => b.addEventListener('click', () => {
      confirmDanger('删除媒体', '确定删除这个文件吗？', async () => {
        await api('/api/admin/media/' + b.dataset.delmedia, { method: 'DELETE' });
        toast('已删除'); await refreshMedia(); renderMedia();
      });
    }));
  }

  async function uploadFiles(files) {
    for (const file of files) {
      if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) { toast('仅支持 PNG/JPG/WebP/GIF'); continue; }
      if (file.size > 10 * 1024 * 1024) { toast('文件不能超过 10MB'); continue; }
      const dataUrl = await readAsDataURL(file);
      try {
        await api('/api/upload', { method: 'POST', body: { dataUrl, filename: file.name } });
        toast(`已上传 ${file.name}`);
      } catch (e) { toast('上传失败：' + e.message); }
    }
    await refreshMedia(); renderMedia();
  }
  function readAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(file);
    });
  }
  async function refreshMedia() {
    const res = await api('/api/admin/media');
    state.media = res.list;
  }

  /* ---------------- 分类与标签 ---------------- */
  function renderTaxonomy() {
    const el = $('#view-taxonomy');
    const catList = state.categories.map(c => `<div style="display:flex;align-items:center;gap:8px;padding:10px 0;border-bottom:1px solid var(--border)">
      <span style="flex:1">${esc(c.name)} <span style="color:var(--muted);font-size:12px">(${c.post_count} 篇)</span></span>
      <button class="mini-btn" data-renamecat="${c.id}" data-name="${esc(c.name)}">重命名</button>
      <button class="mini-btn danger" data-delcat="${c.id}" data-name="${esc(c.name)}" data-count="${c.post_count}">删除</button>
    </div>`).join('');
    const tagList = state.tags.map(t => `<span class="tag" style="display:inline-flex;align-items:center;gap:8px;padding:8px 12px;margin:4px">
      ${esc(t.name)} <small style="color:var(--muted)">${t.post_count}</small>
      <button data-renametag="${t.id}" data-name="${esc(t.name)}" style="background:none;border:none;cursor:pointer;color:var(--accent)">✎</button>
      <button data-deltag="${t.id}" data-name="${esc(t.name)}" data-count="${t.post_count}" style="background:none;border:none;cursor:pointer;color:var(--status-danger)">✕</button>
    </span>`).join('');
    el.innerHTML = `
      <div class="panel">
        <h3 class="panel-title">📁 分类</h3>
        <div style="display:flex;gap:10px;margin-bottom:14px"><input id="new-cat" placeholder="新分类名称" style="flex:1;min-height:44px;padding:10px;background:var(--background-2);border:1px solid var(--border);border-radius:10px;color:var(--text)"><button class="btn btn-primary" id="add-cat">添加</button></div>
        ${catList || '<p style="color:var(--muted)">暂无分类</p>'}
      </div>
      <div class="panel">
        <h3 class="panel-title">🏷️ 标签</h3>
        <div style="display:flex;gap:10px;margin-bottom:14px"><input id="new-tag" placeholder="新标签名称" style="flex:1;min-height:44px;padding:10px;background:var(--background-2);border:1px solid var(--border);border-radius:10px;color:var(--text)"><button class="btn btn-primary" id="add-tag">添加</button></div>
        <div class="chip-manage">${tagList || '<p style="color:var(--muted)">暂无标签</p>'}</div>
      </div>`;

    $('#add-cat').addEventListener('click', async () => {
      const name = $('#new-cat').value.trim();
      if (!name) return;
      try { await api('/api/admin/categories', { method: 'POST', body: { name } }); toast('分类已添加'); await reloadTaxonomy(); }
      catch (e) { toast(e.message); }
    });
    $('#add-tag').addEventListener('click', async () => {
      const name = $('#new-tag').value.trim();
      if (!name) return;
      try { await api('/api/admin/tags', { method: 'POST', body: { name } }); toast('标签已添加'); await reloadTaxonomy(); }
      catch (e) { toast(e.message); }
    });
    $$('[data-renamecat]', el).forEach(b => b.addEventListener('click', () => {
      modal({ title: '重命名分类', body: `<div class="field"><label>新名称</label><input id="rn" value="${esc(b.dataset.name)}"></div>`, confirmText: '保存',
        onConfirm: async (root) => { try { await api('/api/admin/categories/' + b.dataset.renamecat, { method: 'PUT', body: { name: $('#rn', root).value.trim() } }); toast('已重命名'); await reloadTaxonomy(); } catch (e) { toast(e.message); } } });
    }));
    $$('[data-delcat]', el).forEach(b => b.addEventListener('click', () => {
      const n = Number(b.dataset.count);
      confirmDanger('删除分类', n > 0 ? `该分类下有 ${n} 篇文章，请先转移后再删除。` : '确定删除这个分类吗？', async () => {
        try { await api('/api/admin/categories/' + b.dataset.delcat, { method: 'DELETE' }); toast('已删除'); await reloadTaxonomy(); }
        catch (e) { toast(e.message); }
      });
    }));
    $$('[data-renametag]', el).forEach(b => b.addEventListener('click', () => {
      modal({ title: '重命名标签', body: `<div class="field"><label>新名称</label><input id="rn" value="${esc(b.dataset.name)}"></div>`, confirmText: '保存',
        onConfirm: async (root) => { try { await api('/api/admin/tags/' + b.dataset.renametag, { method: 'PUT', body: { name: $('#rn', root).value.trim() } }); toast('已重命名'); await reloadTaxonomy(); } catch (e) { toast(e.message); } } });
    }));
    $$('[data-deltag]', el).forEach(b => b.addEventListener('click', () => {
      const n = Number(b.dataset.count);
      confirmDanger('删除标签', n > 0 ? `该标签被 ${n} 篇文章使用，删除后会从这些文章中移除。确定继续吗？` : '确定删除这个标签吗？', async () => {
        try { await api('/api/admin/tags/' + b.dataset.deltag, { method: 'DELETE' }); toast('已删除'); await reloadTaxonomy(); }
        catch (e) { toast(e.message); }
      });
    }));
  }
  async function reloadTaxonomy() {
    const [cats, tags] = await Promise.all([api('/api/admin/categories'), api('/api/admin/tags')]);
    state.categories = cats.list; state.tags = tags.list;
    renderTaxonomy();
  }

  /* ---------------- 站点设置 ---------------- */
  function renderSettings() {
    const el = $('#view-settings');
    const s = state.settings;
    el.innerHTML = `
      <div class="panel">
        <h3 class="panel-title">🏠 站点信息</h3>
        <div class="form-grid">
          <div class="field"><label>博客名称</label><input id="st-name" value="${esc(s.site.name)}"></div>
          <div class="field"><label>副标题</label><input id="st-sub" value="${esc(s.site.subtitle)}"></div>
          <div class="field"><label>网站起始时间（运行时间计算基准，Asia/Shanghai）</label><input id="st-start" value="${esc(s.site.siteStartTime)}" placeholder="2026-01-01T00:00:00+08:00"></div>
          <div class="field"><label>默认主题</label><select id="st-theme"><option value="deep" ${s.site.defaultTheme === 'deep' ? 'selected' : ''}>深海蓝</option><option value="light" ${s.site.defaultTheme === 'light' ? 'selected' : ''}>浅海蓝</option></select></div>
          <div class="field"><label>每页文章数</label><input id="st-per" type="number" min="1" max="50" value="${s.site.perPage}"></div>
        </div>
      </div>
      <div class="panel">
        <h3 class="panel-title">👤 个人介绍</h3>
        <div class="form-grid">
          <div class="field"><label>姓名</label><input id="ab-name" value="${esc(s.about.name)}"></div>
          <div class="field"><label>身份 / 职业</label><input id="ab-role" value="${esc(s.about.role)}"></div>
          <div class="field"><label>城市</label><input id="ab-city" value="${esc(s.about.city)}"></div>
          <div class="field"><label>头像 URL（留空用首字）</label><input id="ab-avatar" value="${esc(s.about.avatar)}"></div>
          <div class="field full"><label>简介</label><textarea id="ab-bio" rows="3">${esc(s.about.bio)}</textarea></div>
          <div class="field full"><label>技能标签（逗号分隔）</label><input id="ab-skills" value="${esc((s.about.skills || []).join(', '))}"></div>
          <div class="field full"><label>社交链接（每行「名称|URL」）</label><textarea id="ab-socials" rows="3">${esc((s.about.socials || []).map(x => x.label + '|' + x.url).join('\n'))}</textarea></div>
        </div>
      </div>
      <div class="panel">
        <h3 class="panel-title">✨ 特效开关</h3>
        <div class="form-grid">
          <div class="field"><label class="check-row"><input type="checkbox" id="ef-fire" ${s.effects.fireworks ? 'checked' : ''}><label>点击烟花特效</label></label></div>
          <div class="field"><label class="check-row"><input type="checkbox" id="ef-glow" ${s.effects.cursorGlow ? 'checked' : ''}><label>鼠标光晕特效</label></label></div>
          <div class="field"><label>背景动效强度（0–2）</label><input id="ef-bg" type="number" min="0" max="2" step="0.1" value="${s.effects.bgIntensity}"></div>
        </div>
        <div class="form-actions"><button class="btn btn-primary" id="save-settings">保存设置</button></div>
      </div>`;
    $('#save-settings').addEventListener('click', async () => {
      const socials = $('#ab-socials').value.split('\n').map(l => l.trim()).filter(Boolean).map(l => {
        const [label, ...rest] = l.split('|');
        return { label: label.trim(), url: rest.join('|').trim() };
      }).filter(x => x.label && x.url);
      const payload = {
        site: {
          name: $('#st-name').value.trim(), subtitle: $('#st-sub').value.trim(),
          siteStartTime: $('#st-start').value.trim(), defaultTheme: $('#st-theme').value,
          perPage: Number($('#st-per').value) || 6
        },
        about: {
          name: $('#ab-name').value.trim(), role: $('#ab-role').value.trim(), city: $('#ab-city').value.trim(),
          avatar: $('#ab-avatar').value.trim(), bio: $('#ab-bio').value.trim(),
          skills: $('#ab-skills').value.split(/[,，]/).map(s => s.trim()).filter(Boolean), socials
        },
        effects: { fireworks: $('#ef-fire').checked, cursorGlow: $('#ef-glow').checked, bgIntensity: Number($('#ef-bg').value) }
      };
      try {
        const res = await api('/api/admin/settings', { method: 'PUT', body: payload });
        state.settings = res.settings;
        toast('设置已保存，前台刷新后生效');
      } catch (e) { toast('保存失败：' + e.message); }
    });
  }

  /* ---------------- 数据备份 ---------------- */
  function renderBackup() {
    const el = $('#view-backup');
    el.innerHTML = `
      <div class="panel">
        <h3 class="panel-title">⬇️ 导出备份</h3>
        <p style="color:var(--text-secondary)">将全部文章、分类、标签与站点设置导出为 JSON 文件。</p>
        <button class="btn btn-primary" id="do-export">导出 JSON 备份</button>
      </div>
      <div class="panel">
        <h3 class="panel-title">⬆️ 从 JSON 导入</h3>
        <p style="color:var(--text-secondary)">导入会覆盖现有全部数据，请先导出备份。导入前会二次确认并校验格式。</p>
        <input type="file" id="import-file" accept="application/json,.json" style="margin-bottom:12px">
        <button class="btn" id="do-import">校验并导入</button>
      </div>`;
    $('#do-export').addEventListener('click', async () => {
      try {
        const res = await fetch(API_BASE + '/api/admin/backup');
        if (!res.ok) throw new Error('导出失败');
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'blog-backup-' + new Date().toISOString().slice(0, 10) + '.json';
        a.click();
        URL.revokeObjectURL(url);
        toast('备份已导出');
      } catch (e) { toast(e.message); }
    });
    $('#do-import').addEventListener('click', () => {
      const f = $('#import-file').files[0];
      if (!f) { toast('请先选择 JSON 文件'); return; }
      const reader = new FileReader();
      reader.onload = async () => {
        let payload;
        try { payload = JSON.parse(reader.result); } catch { toast('JSON 格式无效'); return; }
        if (!payload.posts || !payload.categories) { toast('备份文件格式不正确'); return; }
        modal({
          title: '确认导入',
          body: `<p style="color:var(--status-danger);font-weight:600">此操作将覆盖现有全部数据（含 ${payload.posts.length} 篇文章），且不可撤销。确定继续吗？</p>`,
          confirmText: '确认覆盖导入', danger: true,
          onConfirm: async () => {
            try {
              await api('/api/admin/import', { method: 'POST', body: payload });
              toast('导入成功'); await bootData(); renderBackup();
            } catch (e) { toast('导入失败：' + e.message); }
          }
        });
      };
      reader.readAsText(f);
    });
  }

  /* ---------------- 启动 ---------------- */
  async function init() {
    $('#login-form').addEventListener('submit', doLogin);
    $('#logout-btn').addEventListener('click', doLogout);
    $('#mobile-logout').addEventListener('click', doLogout);
    $('#view-site-btn').addEventListener('click', () => window.open('/', '_blank'));
    $$('[data-view]').forEach(b => b.addEventListener('click', () => switchView(b.dataset.view)));
    if (window.OceanFX) window.OceanFX.init();
    try {
      await api('/api/admin/session');
      await bootData();
      showShell();
      switchView('dashboard');
    } catch { showLogin(); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
