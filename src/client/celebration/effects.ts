// Display-only helpers. The caller owns the celebration's lifetime.
export function countUp(element: HTMLElement, score: number, delay: number, duration: number) {
  const startsAt = performance.now() + delay;
  let frame = 0;
  let last = 0;
  element.textContent = '0';

  function draw(now: number) {
    const progress = Math.max(0, Math.min(1, (now - startsAt) / duration));
    const value = Math.round(score * (1 - (1 - progress) ** 2));
    if (value !== last) element.textContent = String(last = value);
    if (progress < 1) frame = requestAnimationFrame(draw);
  }
  if (score) frame = requestAnimationFrame(draw);
  return () => {
    cancelAnimationFrame(frame);
    element.textContent = String(score);
  };
}

type Spark = { x: number; y: number; vx: number; vy: number; born: number; life: number; color: string };
const gold = '#ffdb83';

export function startFireworks(canvas: HTMLCanvasElement, colors: readonly [string, ...string[]], delay: number, confetti: boolean) {
  const context = canvas.getContext('2d');
  if (!context) return () => {};
  const ctx = context;
  const sites = [[.19,.25], [.81,.20], [.09,.52], [.89,.48], [.31,.20], [.72,.35], [.12,.76], [.86,.73]] as const;
  const start = performance.now() + delay;
  let next = start, burst = 0, frame = 0, lastPaint = 0, width = 0, height = 0;
  let sparks: Spark[] = [];
  canvas.hidden = false;
  const resize = new ResizeObserver(([entry]) => {
    width = entry.contentRect.width;
    height = entry.contentRect.height;
    const dpr = Math.min(1.25, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  });
  resize.observe(canvas);

  function draw(now: number) {
    frame = requestAnimationFrame(draw);
    if (now < start || !width || !height) return;
    // The always-on portion needs fewer canvas paints than the opening burst.
    if (now >= start + 3800 && now - lastPaint < 31) return;
    lastPaint = now;
    if (now >= next) {
      const [x, y] = sites[burst % sites.length];
      const color = colors[burst++ % colors.length];
      next = now + (now < start + 3100 ? 520 : 1160);
      for (let i = 0; i < 30; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 26 + Math.random() * Math.min(120, width * .10);
        sparks.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
          born: now, life: 760 + Math.random() * 650, color: i % 4 === 0 ? gold : color });
      }
    }

    ctx.clearRect(0, 0, width, height);
    sparks = sparks.filter(spark => now - spark.born < spark.life);
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (const spark of sparks) {
      const age = now - spark.born;
      const t = age / 1000;
      const x = spark.x * width + spark.vx * t;
      const y = spark.y * height + spark.vy * t + 42 * t * t;
      ctx.globalAlpha = .78 * (1 - age / spark.life);
      ctx.strokeStyle = spark.color;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - spark.vx * .058, y - (spark.vy + 84 * t) * .058);
      ctx.stroke();
    }

    const t = (now - start) / 1000;
    if (confetti && t < 3.8) {
      ctx.globalAlpha = .8 * Math.min(1, (3.8 - t) * 2);
      for (let i = 0; i < 24; i++) {
        // Keep confetti to the sides; nicknames and controls stay readable.
        const side = i % 2, spread = .055 + (i * .027 % .17);
        const x = width * (side ? 1 - spread : spread) + Math.sin(t * 2 + i) * 15;
        const y = height * ((i * .073 % .34) + t * (.1 + i % 5 * .023) - .1);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(i + t * (i % 3 + 1));
        ctx.fillStyle = i % 3 === 0 ? colors[Math.floor(i / 3) % colors.length] : gold;
        ctx.fillRect(-2, -4, 4, 8);
        ctx.restore();
      }
    }
  }

  function visibility() {
    cancelAnimationFrame(frame);
    if (!document.hidden) frame = requestAnimationFrame(draw);
  }

  document.addEventListener('visibilitychange', visibility);
  visibility();
  return () => {
    cancelAnimationFrame(frame);
    document.removeEventListener('visibilitychange', visibility);
    resize.disconnect();
    sparks = [];
    canvas.hidden = true;
    canvas.width = canvas.height = 0;
  };
}
