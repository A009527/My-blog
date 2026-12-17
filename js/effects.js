/* ============================================================
   交互特效：点击烟花、鼠标光晕、点击涟漪
   - 全屏独立 Canvas，pointer-events:none，不阻挡任何交互
   - 节流 / DPR 自适应 / 移动端降量 / 隐藏页暂停 / reduced-motion 禁用
   ============================================================ */
(function () {
  'use strict';

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isTouch = window.matchMedia('(hover: none), (pointer: coarse)').matches;
  const isMobile = window.innerWidth < 768 || isTouch;

  let fireworksOn = true;
  let glowOn = true;

  /* ---------------- 烟花 Canvas ---------------- */
  const canvas = document.getElementById('fx-canvas');
  let ctx = null, W = 0, H = 0, dpr = 1;
  let particles = [];
  let raf = null;
  let lastFire = 0;
  const FIRE_THROTTLE = isMobile ? 220 : 130;
  const MAX_PARTICLES = isMobile ? 110 : 260;
  const COLORS = ['#5ee0d0', '#3fb6d9', '#bfe9ff', '#7fd8ff', '#a0f0e6', '#ffffff'];

  function initCanvas() {
    if (!canvas) return;
    ctx = canvas.getContext('2d');
    resize();
  }

  function resize() {
    if (!canvas) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function burst(x, y) {
    if (!ctx || !fireworksOn || reduce) return;
    const count = Math.min(isMobile ? 22 : 40, MAX_PARTICLES - particles.length);
    if (count <= 0) return;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * .2;
      const speed = 2 + Math.random() * (isMobile ? 3.5 : 5.5);
      particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 1,
        decay: .012 + Math.random() * .014,
        r: 1.5 + Math.random() * 2,
        color: COLORS[(Math.random() * COLORS.length) | 0],
        px: x, py: y
      });
    }
    if (!raf) raf = requestAnimationFrame(tick);
  }

  function tick() {
    if (!ctx) { raf = null; return; }
    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.px = p.x; p.py = p.y;
      p.vy += .07;           // 重力
      p.vx *= .985;          // 阻尼
      p.vy *= .985;
      p.x += p.vx;
      p.y += p.vy;
      p.life -= p.decay;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      // 尾迹
      ctx.beginPath();
      ctx.moveTo(p.px, p.py);
      ctx.lineTo(p.x, p.y);
      ctx.strokeStyle = p.color;
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.lineWidth = p.r;
      ctx.lineCap = 'round';
      ctx.stroke();
      // 亮点
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * .9, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    if (particles.length > 0) raf = requestAnimationFrame(tick);
    else { raf = null; ctx.clearRect(0, 0, W, H); }
  }

  // 全局点击 -> 烟花（排除交互控件本身，但仍在其附近播放）
  document.addEventListener('pointerdown', (e) => {
    const now = Date.now();
    if (now - lastFire < FIRE_THROTTLE) return;
    lastFire = now;
    burst(e.clientX, e.clientY);
  }, { passive: true });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (raf) cancelAnimationFrame(raf);
      raf = null;
    } else if (particles.length && !raf) {
      raf = requestAnimationFrame(tick);
    }
  });

  window.addEventListener('resize', resize, { passive: true });

  /* ---------------- 鼠标光晕（桌面端） ---------------- */
  const glow = document.getElementById('cursor-glow');
  if (glow && !isTouch && !reduce) {
    let gx = 0, gy = 0, cx = 0, cy = 0, glowing = false;
    document.addEventListener('pointermove', (e) => {
      if (!glowOn) return;
      gx = e.clientX; gy = e.clientY;
      if (!glowing) { glowing = true; cx = gx; cy = gy; glow.style.opacity = '1'; }
    }, { passive: true });
    (function follow() {
      cx += (gx - cx) * .12;
      cy += (gy - cy) * .12;
      glow.style.transform = `translate(${cx - 210}px, ${cy - 210}px)`;
      requestAnimationFrame(follow);
    })();
    document.addEventListener('pointerleave', () => { glow.style.opacity = '0'; glowing = false; });
  }

  /* ---------------- 移动端点击涟漪（替代默认高亮） ---------------- */
  if (isTouch || isMobile) {
    document.addEventListener('pointerdown', (e) => {
      const el = e.target.closest('a, button, .post-card, .chip, .page-btn, .nav-link, [role="button"]');
      if (!el) return;
      const r = el.getBoundingClientRect();
      const size = Math.max(r.width, r.height);
      const ripple = document.createElement('span');
      ripple.className = 'tap-ripple';
      ripple.style.width = ripple.style.height = size + 'px';
      ripple.style.left = (e.clientX - r.left - size / 2) + 'px';
      ripple.style.top = (e.clientY - r.top - size / 2) + 'px';
      const prevPos = getComputedStyle(el).position;
      if (prevPos === 'static') el.style.position = 'relative';
      el.style.overflow = 'hidden';
      el.appendChild(ripple);
      setTimeout(() => {
        ripple.remove();
        if (prevPos === 'static') el.style.position = '';
        el.style.overflow = '';
      }, 520);
    }, { passive: true });
  }

  /* ---------------- 对外接口 ---------------- */
  window.OceanFX = {
    init: initCanvas,
    setFireworks(v) { fireworksOn = !!v; },
    setGlow(v) {
      glowOn = !!v;
      if (glow) glow.style.opacity = v ? '0' : '0';
    }
  };
})();
