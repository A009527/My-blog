/* ============================================================
   海洋背景动画：光柱、气泡、海雪、波浪（纯 Canvas，无外部图片）
   ============================================================ */
(function () {
  'use strict';

  const canvas = document.getElementById('ocean-bg');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let W = 0, H = 0, dpr = 1;
  let intensity = 1; // 由设置注入
  let running = true;
  let raf = null;

  let bubbles = [];
  let snow = [];
  let t = 0;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    initParticles();
  }

  function rand(a, b) { return a + Math.random() * (b - a); }

  function initParticles() {
    const area = (W * H) / 1000000; // 百万像素为单位
    const bubbleCount = Math.round(rand(14, 22) * area * intensity);
    const snowCount = Math.round(rand(60, 100) * area * intensity);

    bubbles = Array.from({ length: Math.max(6, bubbleCount) }, () => ({
      x: rand(0, W),
      y: rand(0, H),
      r: rand(2, 9),
      sp: rand(.15, .5),
      drift: rand(-.3, .3),
      alpha: rand(.08, .3)
    }));
    snow = Array.from({ length: Math.max(30, snowCount) }, () => ({
      x: rand(0, W),
      y: rand(0, H),
      r: rand(.5, 2),
      sp: rand(.05, .25),
      drift: rand(-.15, .15),
      alpha: rand(.1, .45)
    }));
  }

  function drawLightShafts() {
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, 'rgba(94,224,208,.05)');
    grad.addColorStop(.5, 'rgba(63,182,217,.03)');
    grad.addColorStop(1, 'rgba(94,224,208,.05)');
    ctx.fillStyle = grad;

    const shafts = Math.max(2, Math.round(3 * intensity));
    for (let i = 0; i < shafts; i++) {
      const x = (W * (i + .5)) / shafts + Math.sin(t * .0002 + i) * 60;
      ctx.save();
      ctx.translate(x, 0);
      ctx.rotate(.18);
      const g = ctx.createLinearGradient(0, -100, 0, H + 200);
      g.addColorStop(0, 'rgba(160,235,255,.10)');
      g.addColorStop(1, 'rgba(160,235,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(-50, -100, 100, H + 300);
      ctx.restore();
    }
  }

  function drawWaves() {
    ctx.save();
    ctx.globalAlpha = .12 * intensity;
    ctx.lineWidth = 1.5;
    for (let layer = 0; layer < 3; layer++) {
      ctx.beginPath();
      ctx.strokeStyle = layer === 0 ? '#5ee0d0' : '#3fb6d9';
      const baseY = H * (.78 + layer * .06);
      for (let x = 0; x <= W; x += 12) {
        const y = baseY
          + Math.sin(x * .006 + t * .0008 + layer) * 18
          + Math.sin(x * .013 - t * .0005) * 8;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawBubbles() {
    for (const b of bubbles) {
      b.y -= b.sp;
      b.x += b.drift;
      if (b.y < -20) { b.y = H + 20; b.x = rand(0, W); }
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(191,233,255,${b.alpha})`;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = `rgba(191,233,255,${b.alpha * .3})`;
      ctx.fill();
    }
  }

  function drawSnow() {
    for (const s of snow) {
      s.y += s.sp;
      s.x += s.drift;
      if (s.y > H + 10) { s.y = -10; s.x = rand(0, W); }
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(220,245,255,${s.alpha})`;
      ctx.fill();
    }
  }

  function frame(ts) {
    if (!running) return;
    t = ts || 0;
    ctx.clearRect(0, 0, W, H);
    drawLightShafts();
    drawWaves();
    drawBubbles();
    drawSnow();
    if (!reduce) raf = requestAnimationFrame(frame);
  }

  function start() {
    if (reduce) { // 静态渲染一帧
      running = true;
      frame(0);
      running = false;
      return;
    }
    running = true;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(frame);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { running = false; cancelAnimationFrame(raf); }
    else { start(); }
  });

  window.addEventListener('resize', () => {
    resize();
    if (reduce) frame(0);
  }, { passive: true });

  // 暴露设置接口
  window.OceanBG = {
    setIntensity(v) { intensity = Math.max(0, Math.min(2, Number(v) || 1)); initParticles(); },
    start,
    stop() { running = false; cancelAnimationFrame(raf); }
  };

  resize();
  start();
})();
