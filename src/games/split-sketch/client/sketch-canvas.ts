import { ART_HEIGHT, ART_WIDTH, INK, INK_WIDTH, MAX_POINTS, MAX_STROKES,
  type Bounds, type CompositeLayer, type Point, type SketchAssignment, type Strokes } from '../shared/sketch.js';

function setInk(ctx: CanvasRenderingContext2D) {
  ctx.strokeStyle = ctx.fillStyle = INK;
  ctx.lineWidth = INK_WIDTH;
  ctx.lineCap = ctx.lineJoin = 'round';
}

function paintStrokes(ctx: CanvasRenderingContext2D, strokes: Strokes) {
  for (const [first, ...rest] of strokes) {
    ctx.beginPath();
    if (rest.length === 0) {
      ctx.arc(...first, INK_WIDTH / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.moveTo(...first);
      for (const point of rest) ctx.lineTo(...point);
      ctx.stroke();
    }
  }
}

export function paintComposite(canvas: HTMLCanvasElement, layers: CompositeLayer[]) {
  // A larger backing surface keeps lines sharp on a projector / high-DPI display.
  const scale = 3;
  canvas.width = ART_WIDTH * scale;
  canvas.height = ART_HEIGHT * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);
  setInk(ctx);
  for (const layer of layers) {
    if ('paths' in layer) {
      layer.paths.forEach(path => ctx.stroke(new Path2D(path)));
    } else {
      paintStrokes(ctx, layer.strokes);
    }
  }
}

export function mountSketchCanvas(canvas: HTMLCanvasElement, changed: () => void, inkChanged: () => void) {
  const ctx = canvas.getContext('2d')!;
  const strokes: Strokes = [];
  let assignment: SketchAssignment | null = null;
  let enabled = false;
  let pointer: number | undefined;
  let pointCount = 0;

  function redraw() {
    if (!assignment) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const pixelWidth = Math.round(rect.width * dpr);
    const pixelHeight = Math.round(rect.height * dpr);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    ctx.resetTransform();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const [x, y, width, height] = assignment.bounds;
    const scale = Math.min(canvas.width / width, canvas.height / height);
    ctx.translate((canvas.width - scale * width) / 2, (canvas.height - scale * height) / 2);
    ctx.scale(scale, scale);
    ctx.translate(-x, -y);

    // Registration dots are drawn separately and never enter the stroke data.
    ctx.fillStyle = '#b2a7c2';
    for (const point of assignment.anchors) {
      ctx.beginPath();
      ctx.arc(...point, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    setInk(ctx);
    paintStrokes(ctx, strokes);
  }

  function pointAt(event: PointerEvent, [x, y, width, height]: Bounds): Point | undefined {
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / width, rect.height / height);
    const dx = (event.clientX - rect.left - (rect.width - width * scale) / 2) / scale;
    const dy = (event.clientY - rect.top - (rect.height - height * scale) / 2) / scale;
    if (dx < 0 || dy < 0 || dx > width || dy > height) return;
    return [x + Math.round(dx), y + Math.round(dy)];
  }

  function refresh() { redraw(); changed(); }

  function finish(cancel: boolean) {
    const active = pointer;
    if (active === undefined) return;
    pointer = undefined;
    if (canvas.hasPointerCapture(active)) canvas.releasePointerCapture(active);
    if (cancel) {
      pointCount -= strokes.pop()!.length;
      inkChanged();
    }
    refresh();
  }

  function addPoint(event: PointerEvent, final = false) {
    if (!assignment || pointer !== event.pointerId) return;
    const point = pointAt(event, assignment.bounds);
    if (!point) return finish(false);
    const line = strokes.at(-1)!;
    const last = line.at(-1)!;
    const distance = Math.hypot(point[0] - last[0], point[1] - last[1]);
    if (pointCount >= MAX_POINTS || distance < (final ? 1 : 2)) return;
    line.push(point);
    pointCount++;
    inkChanged();
    redraw();
  }

  canvas.addEventListener('pointerdown', event => {
    if (!enabled || !assignment || pointer !== undefined || event.button !== 0
      || strokes.length >= MAX_STROKES || pointCount >= MAX_POINTS) return;
    const point = pointAt(event, assignment.bounds);
    if (!point) return;
    pointer = event.pointerId;
    canvas.setPointerCapture(pointer);
    strokes.push([point]);
    pointCount++;
    inkChanged();
    refresh();
  });
  canvas.addEventListener('pointermove', event => addPoint(event));
  canvas.addEventListener('pointerup', event => {
    if (event.pointerId !== pointer) return;
    addPoint(event, true);
    finish(false);
  });
  for (const event of ['pointercancel', 'lostpointercapture'] as const) {
    canvas.addEventListener(event, e => { if (pointer === e.pointerId) finish(true); });
  }
  window.addEventListener('blur', () => finish(true));
  new ResizeObserver(redraw).observe(canvas);

  return {
    show(next: SketchAssignment | null, draw: boolean) {
      if (next?.roundId !== assignment?.roundId || !draw) finish(false);
      if (next?.roundId !== assignment?.roundId) {
        strokes.length = 0;
        if (next?.draft) strokes.push(...next.draft);
        pointCount = strokes.reduce((sum, line) => sum + line.length, 0);
        if (!next) canvas.width = 0; // Do not retain the old drawer bitmap on a guesser phone.
      }
      assignment = next;
      enabled = draw;
      if (next) canvas.style.aspectRatio = `${next.bounds[2]} / ${next.bounds[3]}`;
      refresh();
    },
    undo() { if (enabled && pointer === undefined && strokes.length) {
      pointCount -= strokes.pop()!.length;
      inkChanged();
      refresh();
    } },
    clear() { if (enabled && pointer === undefined) {
      strokes.length = 0;
      pointCount = 0;
      inkChanged();
      refresh();
    } },
    ready: () => strokes.length > 0 && pointer === undefined,
    full: () => strokes.length >= MAX_STROKES || pointCount >= MAX_POINTS,
    strokes: () => strokes,
  };
}
