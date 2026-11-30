/**
 * "Sticker / paper" look for reels and scenes — cream paper with grain and a
 * dot grid, white sticker cards with a thick black outline and a hard offset
 * shadow, orange splats and hand-drawn underlines. The Project Two fox peeks in
 * from the bottom-right corner.
 */
export const PAPER = {
  bg: "#F4EEE4",
  bg2: "#EDE4D6",
  ink: "#111111",
  muted: "#6F675C",
  orange: "#FF5A1F",
  card: "#FFFFFF",
};

let grain: CanvasPattern | null | undefined;

/** Fine paper grain, generated once and tiled. */
function grainPattern(ctx: CanvasRenderingContext2D) {
  if (grain !== undefined) return grain;
  try {
    const c = document.createElement("canvas");
    c.width = c.height = 220;
    const g = c.getContext("2d");
    if (!g) return (grain = null);
    const img = g.createImageData(220, 220);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = rnd();
      const dark = v < 0.5;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = dark ? 60 : 255;
      img.data[i + 3] = Math.round(Math.abs(v - 0.5) * 38);
    }
    g.putImageData(img, 0, 0);
    grain = ctx.createPattern(c, "repeat");
  } catch {
    grain = null;
  }
  return grain;
}

/** Cream paper background: soft vignette, dot grid, grain and a few slow orange splats. */
export function drawPaper(ctx: CanvasRenderingContext2D, W: number, H: number, t: number, seed = 0) {
  ctx.save();
  ctx.fillStyle = PAPER.bg;
  ctx.fillRect(0, 0, W, H);
  const v = ctx.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.2, W / 2, H * 0.5, Math.max(W, H) * 0.75);
  v.addColorStop(0, "rgba(255,255,255,0.55)");
  v.addColorStop(1, "rgba(160,140,110,0.18)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);

  // Dot grid.
  const step = Math.round(W * 0.037);
  ctx.fillStyle = "rgba(17,17,17,0.09)";
  for (let y = step / 2; y < H; y += step) for (let x = step / 2; x < W; x += step) ctx.fillRect(x, y, 3, 3);

  const p = grainPattern(ctx);
  if (p) {
    ctx.fillStyle = p;
    ctx.fillRect(0, 0, W, H);
  }

  // Decorative splats and sparkles, placed per shot so every beat feels hand-made.
  const s = seed * 1.7;
  splat(ctx, W * (0.12 + 0.05 * Math.sin(s)), H * (0.33 + 0.04 * Math.cos(s)), W * 0.05, t * 0.25 + s, PAPER.orange, 0.9);
  sparkle(ctx, W * (0.9 - 0.04 * Math.cos(s)), H * (0.3 + 0.05 * Math.sin(s * 2)), W * 0.028, t);
  sparkle(ctx, W * (0.08 + 0.03 * Math.cos(s)), H * 0.62, W * 0.02, t + 1.3);
  ctx.restore();
}

/** Spiky "splat" / starburst like the stickers on @notvokzzy posts. */
export function splat(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number, color: string, alpha = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha *= alpha;
  ctx.beginPath();
  const n = 13;
  for (let i = 0; i <= n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2;
    const rr = i % 2 ? r * (0.55 + 0.08 * Math.sin(i * 3.1)) : r * (1 + 0.12 * Math.cos(i * 1.7));
    const px = Math.cos(a) * rr;
    const py = Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

/** Four-point sparkle that gently pulses. */
export function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, t: number) {
  const k = 0.85 + 0.15 * Math.sin(t * 3);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(0, 0, r, 0);
  ctx.quadraticCurveTo(0, 0, 0, r);
  ctx.quadraticCurveTo(0, 0, -r, 0);
  ctx.quadraticCurveTo(0, 0, 0, -r);
  ctx.fillStyle = PAPER.ink;
  ctx.fill();
  ctx.restore();
}

function roundPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * White sticker card: hard black shadow offset down-right, thick black outline,
 * slight rotation around its centre. `inner` draws the content clipped to the card.
 */
export function stickerCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: { r?: number; rot?: number; fill?: string; line?: number; shadow?: number; inner?: (x: number, y: number, w: number, h: number) => void } = {},
) {
  const r = opts.r ?? Math.min(w, h) * 0.06;
  const line = opts.line ?? Math.max(4, w * 0.008);
  const sh = opts.shadow ?? Math.max(8, w * 0.02);
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(((opts.rot ?? 0) * Math.PI) / 180);
  ctx.translate(-w / 2, -h / 2);
  roundPath(ctx, sh, sh, w, h, r);
  ctx.fillStyle = PAPER.ink;
  ctx.fill();
  roundPath(ctx, 0, 0, w, h, r);
  ctx.fillStyle = opts.fill ?? PAPER.card;
  ctx.fill();
  if (opts.inner) {
    ctx.save();
    roundPath(ctx, 0, 0, w, h, r);
    ctx.clip();
    opts.inner(0, 0, w, h);
    ctx.restore();
  }
  roundPath(ctx, 0, 0, w, h, r);
  ctx.lineWidth = line;
  ctx.strokeStyle = PAPER.ink;
  ctx.stroke();
  ctx.restore();
}

/** Slightly wobbly marker underline that draws itself in (p = 0→1). */
export function underline(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, thick: number, p: number, color = PAPER.orange) {
  if (p <= 0) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = thick;
  ctx.lineCap = "round";
  ctx.beginPath();
  const steps = 16;
  const end = Math.max(1, Math.round(steps * Math.min(1, p)));
  for (let i = 0; i <= end; i++) {
    const px = x + (w * i) / steps;
    const py = y + Math.sin(i * 0.9) * thick * 0.18 - (i / steps) * thick * 0.4;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.restore();
}

/** Rubber-stamp label ("ODMÍTNUTO", "HOTOVO") with a double outline. */
export function stamp(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, rot: number, p: number, color = "#D93A2B") {
  if (p <= 0) return;
  const s = 1.6 - 0.6 * Math.min(1, p);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((rot * Math.PI) / 180);
  ctx.scale(s, s);
  ctx.globalAlpha *= Math.min(1, p * 1.4) * 0.92;
  ctx.font = `900 ${size}px Inter, system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const w = ctx.measureText(text).width + size * 0.7;
  const h = size * 1.45;
  ctx.strokeStyle = color;
  ctx.lineWidth = size * 0.09;
  roundPath(ctx, -w / 2, -h / 2, w, h, size * 0.15);
  ctx.stroke();
  ctx.lineWidth = size * 0.04;
  roundPath(ctx, -w / 2 + size * 0.14, -h / 2 + size * 0.14, w - size * 0.28, h - size * 0.28, size * 0.1);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fillText(text, 0, size * 0.04);
  ctx.restore();
}

/**
 * The fox peeking up from the bottom-right corner: slides in at the start of the
 * reel, then breathes gently. A few black "wow" lines pop around its head.
 */
export function drawMascot(ctx: CanvasRenderingContext2D, img: HTMLImageElement, W: number, H: number, t: number) {
  const portrait = H > W;
  const w = W * (portrait ? 0.36 : 0.2);
  const h = (w * img.naturalHeight) / img.naturalWidth;
  const enter = 1 - Math.pow(1 - Math.min(1, t / 0.7), 3);
  const bob = Math.sin(t * 2.2) * H * 0.004;
  const visible = Math.min(h, H * (portrait ? 0.2 : 0.3));
  const x = W - w - W * 0.02;
  const y = H - visible * enter + bob;
  ctx.save();
  ctx.drawImage(img, x, y, w, h);
  // Action lines around the head.
  if (enter > 0.9) {
    const pulse = 0.6 + 0.4 * Math.abs(Math.sin(t * 2.6));
    ctx.strokeStyle = PAPER.ink;
    ctx.lineCap = "round";
    ctx.lineWidth = Math.max(4, W * 0.006);
    const cx = x + w * 0.5;
    const cy = y + h * 0.18;
    const R = w * 0.55;
    for (const a of [-2.55, -2.2, -1.85, -0.95]) {
      const r1 = R * (0.98 + 0.04 * pulse);
      const r2 = R * (1.12 + 0.08 * pulse);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      ctx.stroke();
    }
  }
  ctx.restore();
}
