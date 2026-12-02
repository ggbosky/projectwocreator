/**
 * Carousel slide renderer (1080×1350) — templates, the paper/sticker look and
 * the Project Two fox standing in the bottom-right corner.
 */
import type { Slide } from "@/lib/types";
import { roundRect, wrap } from "@/lib/video/composer";
import { drawMascot, drawPaper, PAPER, stickerCard, underline } from "@/lib/video/paper";

export type Template = "paper" | "ember" | "clean" | "compare";
export type SlotKey = "bg" | "then" | "now";
export type Images = Record<number, Partial<Record<SlotKey, string>>>;

export const W = 1080;
export const H = 1350;

const loaded = new Map<string, HTMLImageElement>();
const waiting = new Map<string, Set<() => void>>();
/** Cached image; every canvas that asked for it before it loaded gets redrawn once it does. */
function img(url: string, onLoad: () => void) {
  let i = loaded.get(url);
  if (!i) {
    i = new Image();
    i.crossOrigin = "anonymous";
    i.onload = () => {
      waiting.get(url)?.forEach((f) => f());
      waiting.delete(url);
    };
    i.src = url;
    loaded.set(url, i);
  }
  if (i.complete && i.naturalWidth) return i;
  if (!waiting.has(url)) waiting.set(url, new Set());
  waiting.get(url)!.add(onLoad);
  return null;
}

function cover(ctx: CanvasRenderingContext2D, im: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const s = Math.max(w / im.naturalWidth, h / im.naturalHeight);
  const dw = im.naturalWidth * s;
  const dh = im.naturalHeight * s;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.drawImage(im, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  ctx.restore();
}

/** Fox size on slides (fraction of the video size) and the top of the zone it occupies. */
const FOX_SIZE = 0.85;
const FOX_TOP = H - H * 0.39 * FOX_SIZE * 0.94 - 50;

/**
 * Wraps text line by line; lines that would run into the fox's corner get the
 * narrower width, so copy flows around the mascot instead of under it.
 */
function wrapAround(ctx: CanvasRenderingContext2D, text: string, top: number, lineH: number, fullW: number, narrowW: number, fox: boolean) {
  const out: { text: string; y: number }[] = [];
  let y = top;
  for (const para of text.split("\n")) {
    let cur = "";
    for (const w of para.split(/\s+/).filter(Boolean)) {
      const maxW = fox && y > FOX_TOP ? narrowW : fullW;
      const test = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(test).width > maxW && cur) {
        out.push({ text: cur, y });
        y += lineH;
        cur = w;
      } else cur = test;
    }
    if (cur) {
      out.push({ text: cur, y });
      y += lineH;
    }
  }
  return out;
}

/** "Tvůj web *ztrácí* zákazníky" → the starred word is the accent; without stars the last word is. */
function accentTokens(text: string) {
  const words = text.split(/\s+/).filter(Boolean);
  const starred = words.some((w) => /^\*.+\*[.,!?…:;]*$/.test(w));
  return words.map((w, i) => ({ text: w.replace(/\*/g, ""), em: starred ? /^\*.+\*[.,!?…:;]*$/.test(w) : i === words.length - 1 }));
}

/** Sticker / paper slide in the @notvokzzy look: cream paper, black headline, orange underlined word, sticker cards. */
function renderPaper(ctx: CanvasRenderingContext2D, slide: Slide, imgs: Partial<Record<SlotKey, string>>, fox: boolean, redraw: () => void) {
  drawPaper(ctx, W, H, 0, slide.index);
  const first = slide.index === 1;
  const size = first ? 104 : 82;
  const lineH = size * 1.1;
  ctx.font = `900 ${size}px Inter, system-ui, sans-serif`;
  ctx.textBaseline = "alphabetic";
  // Headline, centred, accent word orange with a marker underline.
  const tokens = accentTokens(slide.headline);
  const space = ctx.measureText(" ").width;
  const lines: { toks: typeof tokens; width: number }[] = [];
  let cur: { toks: typeof tokens; width: number } = { toks: [], width: 0 };
  for (const t of tokens) {
    const w = ctx.measureText(t.text).width;
    if (cur.toks.length && cur.width + space + w > W - 160) {
      lines.push(cur);
      cur = { toks: [], width: 0 };
    }
    cur.width += (cur.toks.length ? space : 0) + w;
    cur.toks.push(t);
  }
  if (cur.toks.length) lines.push(cur);
  const bg = imgs.bg ? img(imgs.bg, redraw) : null;
  let y = first && !bg ? H * 0.24 : 170;
  for (const ln of lines) {
    let x = (W - ln.width) / 2;
    for (const t of ln.toks) {
      const w = ctx.measureText(t.text).width;
      ctx.fillStyle = t.em ? PAPER.orange : PAPER.ink;
      ctx.fillText(t.text, x, y);
      if (t.em) underline(ctx, x - 4, y + size * 0.2, w + 8, size * 0.11, 1);
      x += w + space;
    }
    y += lineH;
  }
  y += 30;
  // Picture in a tilted sticker card.
  if (bg) {
    const ch = Math.min(H * 0.36, FOX_TOP - y - 60);
    stickerCard(ctx, 110, y, W - 220, ch, {
      rot: slide.index % 2 ? 2 : -2,
      r: 36,
      inner: (x0, y0, w0, h0) => {
        const s = Math.max(w0 / bg.naturalWidth, h0 / bg.naturalHeight);
        ctx.drawImage(bg, x0 + (w0 - bg.naturalWidth * s) / 2, y0 + (h0 - bg.naturalHeight * s) / 2, bg.naturalWidth * s, bg.naturalHeight * s);
      },
    });
    y += ch + 80;
  }
  // Body copy: on a white sticker card when it is short enough, flowing around the fox.
  if (slide.body.trim()) {
    ctx.font = "600 44px Inter, system-ui, sans-serif";
    const bodyW = W - 240;
    const max = bg ? 4 : 9;
    let body = wrapAround(ctx, slide.body, y + 70, 60, bodyW, W * 0.5, fox).slice(0, max);
    // A card can't change width halfway: if it reaches the fox, the whole text block narrows.
    if (fox && body.length && body[body.length - 1].y > FOX_TOP) body = wrapAround(ctx, slide.body, y + 70, 60, W * 0.5, W * 0.5, fox).slice(0, max);
    if (body.length) {
      const last = body[body.length - 1].y;
      const cardH = last - y + 50;
      const narrow = fox && last > FOX_TOP;
      stickerCard(ctx, 90, y, narrow ? W * 0.58 : W - 180, cardH, { rot: slide.index % 2 ? -1.2 : 1.2, r: 30 });
      ctx.save();
      ctx.translate(W / 2, y + cardH / 2);
      ctx.rotate(((slide.index % 2 ? -1.2 : 1.2) * Math.PI) / 180);
      ctx.translate(-W / 2, -(y + cardH / 2));
      ctx.fillStyle = PAPER.ink;
      body.forEach((l) => ctx.fillText(l.text, 130, l.y));
      ctx.restore();
    }
  }
}

export function renderCarouselSlide(
  ctx: CanvasRenderingContext2D,
  slide: Slide,
  total: number,
  tpl: Template,
  imgs: Partial<Record<SlotKey, string>>,
  brand: string,
  redraw: () => void,
  foxUrls: string[] = [],
) {
  const poses = foxUrls.map((u) => img(u, redraw)).filter((x): x is HTMLImageElement => Boolean(x));
  const fox = poses.length > 0;
  if (tpl === "paper") {
    ctx.clearRect(0, 0, W, H);
    renderPaper(ctx, slide, imgs, fox, redraw);
    footer(ctx, slide, total, brand, PAPER.ink, "rgba(17,17,17,0.55)", fox);
    if (fox) drawMascot(ctx, poses, W, H, 10, slide.index % 2 ? 0.3 : 5, slide.index, FOX_SIZE);
    return;
  }
  const dark = tpl !== "clean";
  const accent = "#ff5a0f";
  const fg = dark ? "#fafafa" : "#09090b";
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = dark ? "#09090b" : "#fafaf9";
  ctx.fillRect(0, 0, W, H);

  const isCompare = tpl === "compare" && slide.compare;
  if (isCompare) {
    const half = H / 2;
    const thenIm = imgs.then ? img(imgs.then, redraw) : null;
    const nowIm = imgs.now ? img(imgs.now, redraw) : null;
    if (thenIm) {
      cover(ctx, thenIm, 0, 0, W, half);
      ctx.fillStyle = "rgba(60,40,20,0.25)"; // faded, older look
      ctx.fillRect(0, 0, W, half);
    } else {
      const g = ctx.createLinearGradient(0, 0, W, half);
      g.addColorStop(0, "#3b3a36");
      g.addColorStop(1, "#1d1c1a");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, half);
    }
    if (nowIm) cover(ctx, nowIm, 0, half, W, half);
    else {
      const g = ctx.createLinearGradient(0, half, W, H);
      g.addColorStop(0, "#ff3d7f");
      g.addColorStop(1, "#ffb000");
      ctx.fillStyle = g;
      ctx.fillRect(0, half, W, half);
    }
    ctx.fillStyle = "#000";
    ctx.fillRect(0, half - 4, W, 8);
    const label = (text: string, y: number, bg: string) => {
      ctx.font = "italic 900 64px Inter, system-ui, sans-serif";
      const tw = ctx.measureText(text.toUpperCase()).width;
      roundRect(ctx, 40, y, tw + 56, 96, 20);
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.fillText(text.toUpperCase(), 68, y + 70);
    };
    label(slide.compare!.thenLabel, 40, "rgba(0,0,0,0.75)");
    label(slide.compare!.nowLabel, half + 40, accent);
    // Topic caption across the seam
    ctx.font = "800 52px Inter, system-ui, sans-serif";
    const t = slide.headline.replace(/\*/g, "");
    const tw = Math.min(W - 120, ctx.measureText(t).width + 64);
    roundRect(ctx, (W - tw) / 2, half - 48, tw, 96, 48);
    ctx.fillStyle = "#fff";
    ctx.fill();
    ctx.fillStyle = "#09090b";
    ctx.textAlign = "center";
    ctx.fillText(wrap(ctx, t, W - 180)[0] ?? t, W / 2, half + 18);
    ctx.textAlign = "left";
  } else {
    const bg = imgs.bg ? img(imgs.bg, redraw) : null;
    if (bg) {
      cover(ctx, bg, 0, 0, W, H);
      const g = ctx.createLinearGradient(0, H * 0.3, 0, H);
      g.addColorStop(0, "rgba(9,9,11,0.1)");
      g.addColorStop(1, dark ? "rgba(9,9,11,0.92)" : "rgba(250,250,249,0.95)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    } else if (dark) {
      const rg = ctx.createRadialGradient(W * 0.8, 0, 0, W * 0.8, 0, W);
      rg.addColorStop(0, "rgba(255,90,15,0.35)");
      rg.addColorStop(1, "rgba(255,90,15,0)");
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, W, H);
    }
    const first = slide.index === 1;
    const size = first ? 104 : 76;
    ctx.fillStyle = fg;
    ctx.font = `800 ${size}px Inter, system-ui, sans-serif`;
    const lines = wrap(ctx, slide.headline.replace(/\*/g, ""), W - 160);
    const blockTop = bg ? H - 140 - lines.length * size * 1.08 - 260 : first ? H * 0.32 : 220;
    lines.forEach((l, i) => ctx.fillText(l, 80, blockTop + i * size * 1.08));
    // accent underline
    ctx.fillStyle = accent;
    ctx.fillRect(80, blockTop + lines.length * size * 1.08 - size * 0.55, 140, 12);
    ctx.font = "500 44px Inter, system-ui, sans-serif";
    ctx.fillStyle = dark ? "rgba(250,250,250,0.78)" : "rgba(9,9,11,0.72)";
    wrapAround(ctx, slide.body, blockTop + lines.length * size * 1.08 + 60, 60, W - 160, W * 0.52, fox)
      .slice(0, 9)
      .forEach((l) => ctx.fillText(l.text, 80, l.y));
  }

  footer(ctx, slide, total, brand, isCompare ? "#fff" : fg, isCompare ? "rgba(255,255,255,0.85)" : dark ? "rgba(250,250,250,0.6)" : "rgba(9,9,11,0.55)", fox);
  if (fox) drawMascot(ctx, poses, W, H, 10, slide.index % 2 ? 0.3 : 5, slide.index, FOX_SIZE);
}

/** Brand bottom-left; the pager goes top-right when the fox stands in the bottom-right corner. */
function footer(ctx: CanvasRenderingContext2D, slide: Slide, total: number, brand: string, fg: string, muted: string, fox: boolean) {
  ctx.font = "700 34px Inter, system-ui, sans-serif";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = fg;
  ctx.fillText(brand, 80, H - 70);
  ctx.textAlign = "right";
  ctx.fillStyle = muted;
  ctx.fillText(`${slide.index}/${total}${slide.index < total ? "  →" : ""}`, W - 80, fox ? 90 : H - 70);
  ctx.textAlign = "left";
}

