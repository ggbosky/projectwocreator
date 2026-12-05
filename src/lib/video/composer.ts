/**
 * ReelComposer — assembles a VideoProject into a finished vertical video in the
 * browser: AI clips / images / animated scenes, on-screen text with an emphasised
 * word, word-synced subtitles, transitions, progress bar, per-shot voice clips
 * (TTS, recordings or slices of one voiceover), music with automatic ducking.
 * Export records the canvas + mixed audio with MediaRecorder (MP4 where supported).
 */
import { drawScene } from "@/lib/graphics/scenes";
import type { CaptionStyle, Shot, VideoProject, VideoStyle, WordTiming } from "@/lib/types";
import { shotWords } from "./speech";
import { drawMascot, drawPaper, PAPER, stickerCard, underline } from "./paper";

export const ASPECT_SIZE: Record<VideoProject["aspect"], [number, number]> = {
  "9:16": [1080, 1920],
  "1:1": [1080, 1080],
  "16:9": [1920, 1080],
};

const PALETTES: Record<VideoStyle, [string, string, string]> = {
  sticker: [PAPER.bg, PAPER.bg2, PAPER.orange],
  ugc: ["#1f1410", "#3a2418", "#ff7a3d"],
  cinematic: ["#06131a", "#0f2a33", "#ff8c42"],
  meme_edit: ["#1b0b2e", "#4a148c", "#ffd400"],
  game: ["#2b0f3a", "#ff3d7f", "#ffb000"],
  retro_vhs: ["#14213d", "#3d2c8d", "#00e5ff"],
  product_3d: ["#0b0b0e", "#1c1c24", "#ff5a0f"],
  kinetic_text: ["#09090b", "#1a1a1f", "#ff5a0f"],
};

/** High-contrast emphasis colour that reads on dark and light frames (with a dark stroke). */
const EMPHASIS = "#FFCC33";
const BRAND = "#FF5A0F";
const FONT = "Inter, 'Segoe UI', system-ui, sans-serif";

interface Media {
  video?: HTMLVideoElement;
  image?: HTMLImageElement;
  voice?: HTMLAudioElement;
}

export interface ComposerOptions {
  brandName: string;
  showProgress: boolean;
  watermark: boolean;
  /** Mascot poses (the Project Two fox, PNGs with transparency) standing in the bottom-right corner. */
  mascotUrls?: string[];
}

export class ReelComposer {
  readonly width: number;
  readonly height: number;
  private ctx: CanvasRenderingContext2D;
  private media = new Map<string, Media>();
  private starts: number[] = [];
  readonly total: number;
  private raf = 0;
  private playing = false;
  private t0 = 0;
  private offset = 0;
  private activeIndex = -1;
  private images = new Map<string, HTMLImageElement>();
  private music?: HTMLAudioElement;
  private voiceover?: HTMLAudioElement;
  private musicGain?: GainNode;
  private audioCtx?: AudioContext;
  // A media element can be wired into Web Audio only once, so repeat exports reuse its node.
  private audioSources = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>();
  private exporting = false;
  onTime?: (t: number) => void;
  onEnd?: () => void;

  constructor(
    private canvas: HTMLCanvasElement,
    private project: VideoProject,
    private opts: ComposerOptions,
  ) {
    [this.width, this.height] = ASPECT_SIZE[project.aspect];
    canvas.width = this.width;
    canvas.height = this.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas není podporován");
    this.ctx = ctx;
    let acc = 0;
    for (const s of project.shots) {
      this.starts.push(acc);
      acc += s.duration;
    }
    this.total = acc;
    for (const s of project.shots) this.load(s);
    if (project.musicUrl) this.music = this.audio(project.musicUrl);
    if (project.voiceoverUrl) this.voiceover = this.audio(project.voiceoverUrl);
    this.draw(0);
  }

  private audio(src: string) {
    const a = new Audio();
    a.crossOrigin = "anonymous";
    a.src = src;
    a.preload = "auto";
    return a;
  }

  private load(s: Shot) {
    const m: Media = {};
    if (s.videoUrl) {
      const v = document.createElement("video");
      v.crossOrigin = "anonymous";
      v.muted = true;
      v.playsInline = true;
      v.preload = "auto";
      v.src = s.videoUrl;
      v.addEventListener("loadeddata", () => !this.playing && this.draw(this.offset));
      m.video = v;
    } else if (s.imageUrl) {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => !this.playing && this.draw(this.offset);
      img.src = s.imageUrl;
      m.image = img;
    }
    if (s.voiceUrl) m.voice = this.audio(s.voiceUrl);
    this.media.set(s.id, m);
  }

  destroy() {
    this.pause();
    this.media.forEach((m) => {
      m.video?.removeAttribute("src");
      m.video?.load();
      m.voice?.pause();
    });
    this.music?.pause();
    this.voiceover?.pause();
    if (!this.exporting) void this.audioCtx?.close();
  }

  shotAt(t: number) {
    let i = this.starts.length - 1;
    while (i > 0 && this.starts[i] > t) i--;
    return { index: Math.max(0, i), local: t - (this.starts[i] ?? 0) };
  }

  /* -------------------------------- playback ------------------------------- */

  private musicVolume() {
    return this.project.musicVolume ?? 0.32;
  }

  play() {
    if (this.playing || !this.project.shots.length) return;
    if (this.offset >= this.total - 0.05) this.offset = 0;
    this.playing = true;
    this.activeIndex = -1;
    this.t0 = performance.now() - this.offset * 1000;
    if (this.music) {
      this.music.currentTime = this.offset % (this.music.duration || Infinity);
      this.music.volume = this.musicGain ? 1 : this.musicVolume();
      void this.music.play().catch(() => undefined);
    }
    if (this.voiceover) {
      this.voiceover.currentTime = Math.min(this.offset, (this.voiceover.duration || Infinity) - 0.1);
      void this.voiceover.play().catch(() => undefined);
    }
    const tick = () => {
      if (!this.playing) return;
      const t = (performance.now() - this.t0) / 1000;
      if (t >= this.total) {
        this.offset = this.total;
        this.draw(this.total - 0.001);
        this.pause();
        this.onEnd?.();
        return;
      }
      this.offset = t;
      this.syncMedia(t);
      this.duck(t);
      this.draw(t);
      this.onTime?.(t);
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  pause() {
    this.playing = false;
    cancelAnimationFrame(this.raf);
    this.media.forEach((m) => {
      m.video?.pause();
      m.voice?.pause();
    });
    this.music?.pause();
    this.voiceover?.pause();
    this.activeIndex = -1;
  }

  get isPlaying() {
    return this.playing;
  }

  seek(t: number) {
    this.offset = Math.max(0, Math.min(this.total, t));
    if (this.playing) {
      this.t0 = performance.now() - this.offset * 1000;
      this.activeIndex = -1;
    }
    const { index, local } = this.shotAt(this.offset);
    const v = this.media.get(this.project.shots[index]?.id ?? "")?.video;
    if (v && v.readyState > 0) {
      v.currentTime = Math.min(local, (v.duration || local) - 0.05);
      v.addEventListener("seeked", () => this.draw(this.offset), { once: true });
    }
    if (this.music && this.playing) this.music.currentTime = this.offset % (this.music.duration || Infinity);
    if (this.voiceover && this.playing) this.voiceover.currentTime = this.offset;
    this.draw(this.offset);
    this.onTime?.(this.offset);
  }

  /** Starts the clip + voice of the shot under the playhead exactly once per shot. */
  private syncMedia(t: number) {
    const { index, local } = this.shotAt(t);
    const shot = this.project.shots[index];
    if (!shot) return;
    const m = this.media.get(shot.id);
    if (index !== this.activeIndex) {
      const prev = this.project.shots[this.activeIndex];
      if (prev) {
        const pm = this.media.get(prev.id);
        pm?.video?.pause();
        pm?.voice?.pause();
      }
      this.activeIndex = index;
      if (m?.video) {
        m.video.currentTime = Math.min(local, Math.max(0, (m.video.duration || 1) - 0.05));
        void m.video.play().catch(() => undefined);
      }
      if (m?.voice) {
        m.voice.currentTime = (shot.voiceOffset ?? 0) + Math.max(0, local - 0.12);
        if (local < 0.12) {
          const delay = (0.12 - local) * 1000;
          setTimeout(() => this.playing && this.activeIndex === index && void m.voice!.play().catch(() => undefined), delay);
        } else void m.voice.play().catch(() => undefined);
      }
    } else if (m?.voice && shot.voiceDuration && !m.voice.paused) {
      // Stop a slice of a long voiceover at the end of its own segment.
      const end = (shot.voiceOffset ?? 0) + shot.voiceDuration;
      if (m.voice.currentTime >= end) m.voice.pause();
    }
  }

  /** Music drops under the voice and comes back in the gaps. */
  private duck(t: number) {
    if (!this.music) return;
    const { index, local } = this.shotAt(t);
    const shot = this.project.shots[index];
    const speaking =
      Boolean(this.voiceover) ||
      Boolean(shot && (shot.voiceUrl || shot.voiceover.trim()) && local < (shot.voiceDuration ?? shot.duration) + 0.15);
    const target = this.musicVolume() * (speaking ? 0.35 : 1);
    if (this.musicGain && this.audioCtx) this.musicGain.gain.setTargetAtTime(target, this.audioCtx.currentTime, 0.12);
    else this.music.volume = Math.max(0, Math.min(1, this.music.volume + (target - this.music.volume) * 0.15));
  }

  /* --------------------------------- export -------------------------------- */

  static pickMime(): { mime: string; ext: "mp4" | "webm" } {
    const candidates: Array<[string, "mp4" | "webm"]> = [
      ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "mp4"],
      ["video/mp4", "mp4"],
      ["video/webm;codecs=vp9,opus", "webm"],
      ["video/webm;codecs=vp8,opus", "webm"],
      ["video/webm", "webm"],
    ];
    for (const [m, e] of candidates) if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) return { mime: m, ext: e };
    return { mime: "video/webm", ext: "webm" };
  }

  /** Records the whole reel in real time with mixed audio. Resolves with the finished file. */
  async export(onProgress?: (p: number) => void): Promise<{ blob: Blob; ext: "mp4" | "webm" }> {
    if (typeof MediaRecorder === "undefined") throw new Error("Tento prohlížeč neumí nahrávat video (MediaRecorder).");
    let stream: MediaStream;
    try {
      stream = this.canvas.captureStream(30);
    } catch {
      throw new Error("Některý klip nepovoluje export (chybí CORS). Nahrajte ho jako soubor a zkuste to znovu.");
    }
    this.exporting = true;
    const tracks = [...stream.getVideoTracks()];
    const voices = [...this.media.values()].map((m) => m.voice).filter((v): v is HTMLAudioElement => Boolean(v));
    if (this.music || this.voiceover || voices.length) {
      const ac = (this.audioCtx ??= new AudioContext());
      void ac.resume();
      const source = (el: HTMLMediaElement) => {
        let node = this.audioSources.get(el);
        if (!node) this.audioSources.set(el, (node = ac.createMediaElementSource(el)));
        node.disconnect();
        return node;
      };
      this.musicGain?.disconnect();
      const dest = ac.createMediaStreamDestination();
      // Voice bus with gentle compression so levels stay even across clips.
      const comp = ac.createDynamicsCompressor();
      comp.threshold.value = -20;
      comp.ratio.value = 3;
      comp.connect(dest);
      comp.connect(ac.destination);
      for (const v of [...voices, ...(this.voiceover ? [this.voiceover] : [])]) {
        source(v).connect(comp);
      }
      if (this.music) {
        this.musicGain = ac.createGain();
        this.musicGain.gain.value = this.musicVolume();
        source(this.music).connect(this.musicGain);
        this.musicGain.connect(dest);
        this.musicGain.connect(ac.destination);
      }
      tracks.push(...dest.stream.getAudioTracks());
    }
    const { mime, ext } = ReelComposer.pickMime();
    const rec = new MediaRecorder(new MediaStream(tracks), { mimeType: mime, videoBitsPerSecond: 10_000_000, audioBitsPerSecond: 192_000 });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const done = new Promise<Blob>((resolve) => {
      rec.onstop = () => resolve(new Blob(chunks, { type: mime.split(";")[0] }));
    });
    this.pause();
    this.seek(0);
    const prevTime = this.onTime;
    const prevEnd = this.onEnd;
    this.onTime = (t) => {
      prevTime?.(t);
      onProgress?.(t / this.total);
    };
    rec.start(250);
    await new Promise<void>((resolve) => {
      this.onEnd = () => resolve();
      this.play();
    });
    await new Promise((r) => setTimeout(r, 250));
    rec.stop();
    const blob = await done;
    this.onTime = prevTime;
    this.onEnd = prevEnd;
    this.exporting = false;
    onProgress?.(1);
    return { blob, ext };
  }

  /* -------------------------------- drawing -------------------------------- */

  draw(t: number) {
    const { ctx, width: W, height: H } = this;
    const shots = this.project.shots;
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    if (!shots.length) {
      this.background(t, 0);
      ctx.restore();
      return;
    }
    const { index, local } = this.shotAt(t);
    const shot = shots[index];
    const tr = index > 0 ? shot.transition : "cut";
    const k = Math.min(1, local / (tr === "fade" ? 0.35 : 0.28)); // transition progress 0→1

    // Crossfade: previous shot underneath.
    if (tr === "fade" && k < 1) {
      const prev = shots[index - 1];
      this.drawShot(prev, index - 1, prev.duration, t);
      ctx.globalAlpha = easeOut(k);
    }

    ctx.save();
    if (tr === "zoom" && k < 1) {
      const s = 1.18 - 0.18 * easeOut(k);
      ctx.translate(W / 2, H / 2);
      ctx.scale(s, s);
      ctx.translate(-W / 2, -H / 2);
    }
    // No ctx.filter blur here: it falls back to the CPU while recording and stalls the export.
    if (tr === "whip" && k < 1) ctx.translate(W * (1 - easeOut(k)) * 0.6, 0);
    if (tr === "slide" && k < 1) ctx.translate(0, H * (1 - easeOut(k)) * 0.35);
    // Gentle push-in on every beat keeps the frame alive.
    const push = 1 + 0.035 * Math.min(1, local / Math.max(shot.duration, 0.5));
    ctx.translate(W / 2, H / 2);
    ctx.scale(push, push);
    ctx.translate(-W / 2, -H / 2);
    this.drawShot(shot, index, local, t);
    ctx.restore();
    ctx.filter = "none";
    ctx.globalAlpha = 1;

    if (tr === "flash" && k < 1) {
      ctx.fillStyle = `rgba(255,255,255,${0.85 * (1 - k)})`;
      ctx.fillRect(0, 0, W, H);
    }

    this.overlayText(shot, index, local);
    this.mascot(t, local, index);
    this.subtitles(shot, local);
    if (this.opts.showProgress) this.progress(t);
    if (this.opts.watermark) this.watermark();
    ctx.restore();
  }

  private getImage = (url: string): HTMLImageElement | null => {
    let im = this.images.get(url);
    if (!im) {
      im = new Image();
      im.crossOrigin = "anonymous";
      im.onload = () => !this.playing && this.draw(this.offset);
      im.src = url;
      this.images.set(url, im);
    }
    return im.complete && im.naturalWidth ? im : null;
  };

  private drawShot(shot: Shot, index: number, local: number, t: number) {
    const m = this.media.get(shot.id);
    const sticker = this.sticker;
    if (shot.scene && !shot.videoUrl && !shot.imageUrl) {
      const scene = sticker && shot.scene.type !== "meme" ? { ...shot.scene, theme: "paper" as const } : shot.scene;
      drawScene(this.ctx, this.width, this.height, scene, local, shot.duration, this.getImage, this.opts.brandName, this.sceneBox);
      return;
    }
    if (sticker) {
      const v = m?.video && m.video.readyState >= 2 ? m.video : undefined;
      const im = m?.image && m.image.complete && m.image.naturalWidth ? m.image : undefined;
      if (v || im) {
        drawPaper(this.ctx, this.width, this.height, t, index);
        this.stickerMedia(v ?? im!, v ? v.videoWidth : im!.naturalWidth, v ? v.videoHeight : im!.naturalHeight, index, local, shot.duration, !v);
        return;
      }
    }
    const v = m?.video;
    if (v && v.readyState >= 2) {
      this.cover(v, v.videoWidth, v.videoHeight, local, shot.duration);
      this.grade();
      return;
    }
    if (m?.image && m.image.complete && m.image.naturalWidth) {
      this.cover(m.image, m.image.naturalWidth, m.image.naturalHeight, local, shot.duration, true);
      this.grade();
      return;
    }
    this.background(t, index);
    this.motionGraphic(shot, index, local);
  }

  /**
   * Instagram / TikTok safe zone for a 9:16 reel: the app's header covers the top ~12 %,
   * caption + username + audio the bottom ~22 % and the like/comment/share column
   * the right ~12 % of the lower half. Everything that matters stays inside.
   */
  private get reel() {
    return this.height / this.width > 1.5;
  }

  private get sceneBox() {
    const { width: W, height: H } = this;
    return this.reel ? { x: W * 0.06, y: H * 0.12, w: W * 0.86, h: H * 0.475 } : undefined;
  }

  private get sticker() {
    return this.project.style === "sticker";
  }

  /** Sticker look: the clip sits in a tilted white card with a hard shadow instead of filling the frame. */
  private stickerMedia(src: CanvasImageSource, w: number, h: number, index: number, local: number, dur: number, kenBurns: boolean) {
    const { ctx, width: W, height: H } = this;
    const portrait = H > W;
    const bw = W * (portrait ? 0.76 : 0.42);
    const bh = H * (portrait ? 0.33 : 0.55);
    const bx = (W - bw) / 2;
    const by = H * (portrait ? 0.245 : 0.27);
    const pop = easeOutBack(Math.min(1, local / 0.35));
    ctx.save();
    ctx.translate(W / 2, by + bh / 2);
    ctx.scale(0.86 + 0.14 * pop, 0.86 + 0.14 * pop);
    ctx.translate(-W / 2, -(by + bh / 2));
    stickerCard(ctx, bx, by, bw, bh, {
      rot: index % 2 ? 2.2 : -2.2,
      r: W * 0.035,
      inner: (x, y, iw, ih) => {
        const scale = Math.max(iw / w, ih / h) * (kenBurns ? 1 + 0.08 * (local / Math.max(dur, 0.1)) : 1);
        ctx.drawImage(src, x + (iw - w * scale) / 2, y + (ih - h * scale) / 2, w * scale, h * scale);
      },
    });
    ctx.restore();
  }

  private get hasMascot() {
    return Boolean(this.opts.mascotUrls?.length);
  }

  private mascot(t: number, local: number, index: number) {
    const urls = this.opts.mascotUrls ?? [];
    const poses = urls.map((u) => this.getImage(u)).filter((x): x is HTMLImageElement => Boolean(x));
    // In a reel the fox stays left of the action buttons, smaller and lifted so its face sits above the caption.
    const { width: W, height: H } = this;
    if (this.reel) drawMascot(this.ctx, poses, W, H, t, local, index, 0.8, W * 0.87, H * 0.035);
    else drawMascot(this.ctx, poses, W, H, t, local, index);
  }

  /** Draws media covering the frame; stills get a slow Ken Burns push. */
  private cover(src: CanvasImageSource, w: number, h: number, local: number, dur: number, kenBurns = false) {
    const { ctx, width: W, height: H } = this;
    const scale = Math.max(W / w, H / h) * (kenBurns ? 1 + 0.08 * (local / Math.max(dur, 0.1)) : 1);
    const dw = w * scale;
    const dh = h * scale;
    ctx.drawImage(src, (W - dw) / 2, (H - dh) / 2, dw, dh);
  }

  private grade() {
    const { ctx, width: W, height: H } = this;
    const style = this.project.style;
    if (style === "retro_vhs") {
      ctx.fillStyle = "rgba(255,0,128,0.06)";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "rgba(0,0,0,0.12)";
      for (let y = 0; y < H; y += 6) ctx.fillRect(0, y, W, 2);
    }
    if (style === "game") {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, "rgba(255,61,127,0.10)");
      g.addColorStop(1, "rgba(255,176,0,0.12)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    // Readability gradients behind the text zones.
    const v = ctx.createLinearGradient(0, 0, 0, H);
    v.addColorStop(0, "rgba(0,0,0,0.5)");
    v.addColorStop(0.32, "rgba(0,0,0,0)");
    v.addColorStop(0.6, "rgba(0,0,0,0)");
    v.addColorStop(1, "rgba(0,0,0,0.6)");
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
  }

  private background(t: number, index: number) {
    const { ctx, width: W, height: H } = this;
    if (this.sticker) {
      drawPaper(ctx, W, H, t, index);
      return;
    }
    const [a, b, c] = PALETTES[this.project.style];
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, a);
    g.addColorStop(1, b);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 3; i++) {
      const x = W * (0.5 + 0.38 * Math.sin(t * 0.6 + i * 2.1 + index));
      const y = H * (0.5 + 0.32 * Math.cos(t * 0.5 + i * 1.7));
      const r = Math.max(W, H) * (0.35 + 0.08 * i);
      const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, hexA(c, 0.28 - i * 0.07));
      rg.addColorStop(1, hexA(c, 0));
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, W, H);
    }
    if (this.project.style === "retro_vhs") {
      ctx.fillStyle = "rgba(0,0,0,0.18)";
      for (let y = (t * 120) % 6; y < H; y += 6) ctx.fillRect(0, y, W, 2);
    }
  }

  /** Placeholder for a shot without a clip: the shot description as a styled card. */
  private motionGraphic(shot: Shot, index: number, local: number) {
    const { ctx, width: W, height: H } = this;
    const accent = PALETTES[this.project.style][2];
    const p = easeOut(Math.min(1, local / 0.6));
    if (this.sticker) {
      this.stickerBeat(shot, local);
      return;
    }
    ctx.save();
    ctx.globalAlpha = 0.9 * p;
    const boxW = W * 0.78;
    const boxH = H * 0.2;
    const x = (W - boxW) / 2;
    const y = H * 0.42 + (1 - p) * 40;
    roundRect(ctx, x, y, boxW, boxH, 36);
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.fill();
    ctx.strokeStyle = hexA(accent, 0.5);
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = hexA(accent, 1);
    ctx.font = `700 ${Math.round(W * 0.026)}px ${FONT}`;
    ctx.fillText(`ZÁBĚR ${index + 1} · ${shot.camera || "kamera"}`.toUpperCase(), x + 40, y + 70);
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.font = `500 ${Math.round(W * 0.03)}px ${FONT}`;
    wrap(ctx, shot.description || "Popis záběru", boxW - 80)
      .slice(0, 3)
      .forEach((line, i) => ctx.fillText(line, x + 40, y + 130 + i * W * 0.042));
    ctx.restore();
  }

  /**
   * Sticker look, shot without a clip: the beat's points pop in one after another
   * as numbered sticker cards (the active one orange and wiggling), so the frame
   * keeps moving for the whole shot instead of showing a still placeholder.
   */
  private stickerBeat(shot: Shot, local: number) {
    const { ctx, width: W, height: H } = this;
    const items = beatItems(shot);
    const n = items.length;
    const per = shot.duration / n;
    const cur = Math.min(n - 1, Math.floor(local / per));
    const cardW = W * (this.hasMascot ? 0.7 : 0.8);
    const cardH = H * 0.082;
    const gap = H * 0.022;
    const top = H * (this.reel ? 0.4 : 0.46) - (n * (cardH + gap) - gap) / 2;
    const x0 = W * 0.08;
    items.forEach((text, i) => {
      const since = local - i * per;
      if (since < 0) return;
      const pop = Math.min(1, since / 0.35);
      const s = easeOutBack(pop);
      const active = i === cur;
      const wig = active ? Math.sin(local * 5) * 1.2 : 0;
      const y = top + i * (cardH + gap);
      ctx.save();
      ctx.globalAlpha = Math.min(1, pop * 1.6) * (active ? 1 : 0.92);
      ctx.translate(x0 + cardW / 2, y + cardH / 2);
      ctx.scale(s, s);
      ctx.translate(-(x0 + cardW / 2), -(y + cardH / 2));
      stickerCard(ctx, x0, y, cardW, cardH, {
        rot: (i % 2 ? 1.6 : -1.6) + wig,
        r: cardH * 0.28,
        fill: active ? PAPER.orange : PAPER.card,
        inner: (ix, iy, iw, ih) => {
          // Number badge.
          const r = ih * 0.3;
          const bx = ix + ih * 0.5;
          const by = iy + ih / 2;
          ctx.beginPath();
          ctx.arc(bx, by, r, 0, Math.PI * 2);
          ctx.fillStyle = active ? PAPER.card : PAPER.ink;
          ctx.fill();
          ctx.fillStyle = active ? PAPER.orange : PAPER.card;
          ctx.font = `900 ${Math.round(r * 1.15)}px ${FONT}`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(String(i + 1), bx, by + r * 0.06);
          // Text, shrunk to fit.
          const tx = ix + ih * 0.95;
          const maxW = iw - (tx - ix) - ih * 0.3;
          let size = Math.round(ih * 0.42);
          ctx.font = `900 ${size}px ${FONT}`;
          while (size > 18 && ctx.measureText(text).width > maxW) {
            size -= 2;
            ctx.font = `900 ${size}px ${FONT}`;
          }
          ctx.textAlign = "left";
          ctx.fillStyle = active ? PAPER.card : PAPER.ink;
          ctx.fillText(text, tx, by + size * 0.04);
        },
      });
      ctx.restore();
    });
  }

  /** Headline of the beat. `*word*` marks the single emphasised word. */
  private overlayText(shot: Shot, index: number, local: number) {
    if (shot.scene && !shot.videoUrl && !shot.imageUrl) return; // scenes carry their own type
    const raw = (index === 0 && this.project.hookText ? this.project.hookText : shot.onScreenText).trim();
    if (!raw) return;
    const { ctx, width: W, height: H } = this;
    const game = this.project.captionStyle === "game";
    const pop = Math.min(1, local / 0.18);
    const scale = 0.82 + 0.18 * easeOutBack(pop);
    const size = Math.round(W * (index === 0 ? 0.078 : 0.064));
    const tokens = parseEmphasis(game ? raw.toUpperCase() : raw);
    if (!tokens.some((x) => x.em)) {
      // No explicit emphasis: punch the last word of the hook.
      if (index === 0 && tokens.length) tokens[tokens.length - 1].em = true;
    }
    if (this.sticker) {
      this.stickerHeadline(tokens, size, local);
      return;
    }
    ctx.save();
    ctx.font = `${game ? "italic 900" : "900"} ${size}px ${FONT}`;
    const lines = layoutTokens(ctx, tokens, W * 0.82);
    const lineH = size * 1.12;
    const top = Math.max(H * (this.project.aspect === "16:9" ? 0.16 : 0.2) - ((lines.length - 1) * lineH) / 2, this.reel ? H * 0.12 + size * 0.7 : 0);
    ctx.translate(W / 2, top);
    ctx.scale(scale, scale);
    ctx.lineJoin = "round";
    ctx.textBaseline = "middle";
    lines.forEach((line, li) => {
      const y = li * lineH;
      let x = -line.width / 2;
      for (const tok of line.tokens) {
        const w = ctx.measureText(tok.text).width;
        if (tok.em && !game) {
          // Highlight box behind the emphasised word.
          roundRect(ctx, x - size * 0.12, y - size * 0.58, w + size * 0.24, size * 1.12, size * 0.18);
          ctx.fillStyle = BRAND;
          ctx.fill();
          ctx.fillStyle = "#ffffff";
          ctx.fillText(tok.text, x, y + size * 0.02);
        } else {
          ctx.lineWidth = size * (game ? 0.2 : 0.16);
          ctx.strokeStyle = "rgba(0,0,0,0.92)";
          ctx.strokeText(tok.text, x, y);
          ctx.fillStyle = tok.em ? EMPHASIS : game ? PALETTES[this.project.style][2] : "#ffffff";
          ctx.fillText(tok.text, x, y);
        }
        x += w + ctx.measureText(" ").width;
      }
    });
    ctx.restore();
  }

  /** Black bold headline on paper; the emphasised word is orange with a marker underline. */
  private stickerHeadline(tokens: Token[], size: number, local: number) {
    const { ctx, width: W, height: H } = this;
    const pop = Math.min(1, local / 0.22);
    ctx.save();
    ctx.font = `900 ${size}px ${FONT}`;
    const lines = layoutTokens(ctx, tokens, W * 0.84);
    const lineH = size * 1.14;
    // First line just below the app header in a reel.
    const top = this.reel ? H * 0.12 + size * 0.75 : H * (this.project.aspect === "16:9" ? 0.13 : 0.15) - ((lines.length - 1) * lineH) / 2;
    ctx.globalAlpha = pop;
    ctx.translate(0, (1 - easeOut(pop)) * size * 0.4);
    ctx.textBaseline = "middle";
    const ul = Math.max(0, Math.min(1, (local - 0.25) / 0.35));
    lines.forEach((line, li) => {
      const y = top + li * lineH;
      let x = (W - line.width) / 2;
      for (const tok of line.tokens) {
        const w = ctx.measureText(tok.text).width;
        ctx.fillStyle = tok.em ? PAPER.orange : PAPER.ink;
        ctx.fillText(tok.text, x, y);
        if (tok.em) underline(ctx, x - size * 0.04, y + size * 0.56, w + size * 0.08, size * 0.11, ul);
        x += w + ctx.measureText(" ").width;
      }
    });
    ctx.restore();
  }

  /** Subtitles on white sticker labels; the spoken word turns orange. */
  private stickerSubtitles(words: WordTiming[], cur: number, local: number) {
    const { ctx, width: W, height: H } = this;
    const pivot = Math.min(Math.max(cur, 0), words.length - 1);
    const start = Math.floor(pivot / 4) * 4;
    const chunk = words.slice(start, start + 4);
    const size = Math.round(W * 0.055);
    ctx.save();
    ctx.font = `900 ${size}px ${FONT}`;
    ctx.textBaseline = "middle";
    const space = ctx.measureText(" ").width;
    const widths = chunk.map((w) => ctx.measureText(w.w.toUpperCase()).width);
    const textW = widths.reduce((a, b) => a + b, 0) + space * (chunk.length - 1);
    const padX = size * 0.5;
    const fox = this.hasMascot && H > W;
    const bw = Math.min(W * (fox ? 0.6 : 0.86), textW + padX * 2);
    const bh = size * 1.6;
    // With the fox standing bottom-right, the caption moves left next to it.
    const cxCap = fox ? W * 0.06 + bw / 2 : W / 2;
    const bx = cxCap - bw / 2;
    const by = H * (this.project.aspect === "16:9" ? 0.88 : this.reel ? 0.635 : 0.745) - bh / 2;
    const age = local - (chunk[0]?.start ?? 0);
    const p = easeOutBack(Math.min(1, Math.max(0, age) / 0.16));
    ctx.translate(cxCap, by + bh / 2);
    ctx.scale(0.85 + 0.15 * p, 0.85 + 0.15 * p);
    ctx.translate(-cxCap, -(by + bh / 2));
    stickerCard(ctx, bx, by, bw, bh, { rot: (start / 4) % 2 ? 1.2 : -1.2, r: bh * 0.28, line: Math.max(4, W * 0.006), shadow: Math.max(7, W * 0.009) });
    ctx.translate(cxCap, by + bh / 2);
    ctx.rotate((((start / 4) % 2 ? 1.2 : -1.2) * Math.PI) / 180);
    const fit = Math.min(1, (bw - padX * 2) / textW);
    ctx.scale(fit, fit);
    let x = -textW / 2;
    chunk.forEach((w, j) => {
      const i = start + j;
      ctx.fillStyle = i === cur ? PAPER.orange : i < cur ? PAPER.ink : "rgba(17,17,17,0.38)";
      ctx.fillText(w.w.toUpperCase(), x, size * 0.04);
      x += widths[j] + space;
    });
    ctx.restore();
  }

  /** Subtitles synced to the voice word by word. */
  private subtitles(shot: Shot, local: number) {
    if (!shot.voiceover.trim()) return;
    const style: CaptionStyle = this.project.captionStyle;
    const words = shotWords(shot);
    if (!words.length) return;
    const { ctx, width: W, height: H } = this;
    let cur = words.findIndex((w) => local >= w.start && local < w.end);
    if (cur < 0) cur = local < words[0].start ? -1 : local >= words[words.length - 1].end ? words.length : words.findIndex((w) => w.start > local) - 1;
    if (cur < 0 && style !== "minimal") return; // nothing said yet
    if (style === "sticker") {
      this.stickerSubtitles(words, cur, local);
      return;
    }
    // Safe zone: above the platform UI (bottom ~22 %), left of the action buttons.
    const baseY = H * (this.reel ? (style === "minimal" ? 0.72 : 0.64) : style === "minimal" ? 0.8 : this.project.aspect === "16:9" ? 0.8 : 0.68);
    const maxW = W * 0.78;
    ctx.save();
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";

    if (style === "pop") {
      const w = words[Math.min(Math.max(cur, 0), words.length - 1)];
      const age = local - w.start;
      const s = 0.7 + 0.3 * easeOutBack(Math.min(1, age / 0.12));
      const size = Math.round(W * 0.095);
      ctx.font = `900 ${size}px ${FONT}`;
      ctx.translate(W / 2, baseY);
      ctx.scale(s, s);
      ctx.textAlign = "center";
      const text = w.w.toUpperCase();
      ctx.lineWidth = size * 0.2;
      ctx.strokeStyle = "#000";
      ctx.strokeText(text, 0, 0);
      ctx.fillStyle = isKeyWord(w.w) ? EMPHASIS : "#ffffff";
      ctx.fillText(text, 0, 0);
      ctx.restore();
      return;
    }

    const windowSize = style === "minimal" ? 14 : 4;
    const pivot = Math.min(Math.max(cur, 0), words.length - 1);
    const start = style === "minimal" ? 0 : Math.floor(pivot / windowSize) * windowSize;
    const chunk: WordTiming[] = words.slice(start, start + windowSize);
    const size = Math.round(W * (style === "minimal" ? 0.038 : 0.058));
    ctx.font = `${style === "game" ? "italic 900" : "900"} ${size}px ${FONT}`;
    const space = ctx.measureText(" ").width;
    const lines: { items: { w: WordTiming; i: number; width: number }[]; width: number }[] = [];
    let line: { items: { w: WordTiming; i: number; width: number }[]; width: number } = { items: [], width: 0 };
    chunk.forEach((w, j) => {
      const text = style === "minimal" ? w.w : w.w.toUpperCase();
      const width = ctx.measureText(text).width;
      if (line.items.length && line.width + space + width > maxW) {
        lines.push(line);
        line = { items: [], width: 0 };
      }
      line.width += (line.items.length ? space : 0) + width;
      line.items.push({ w, i: start + j, width });
    });
    if (line.items.length) lines.push(line);
    const lh = size * 1.28;
    lines.forEach((ln, li) => {
      let x = W / 2 - ln.width / 2;
      const y = baseY + (li - (lines.length - 1) / 2) * lh;
      for (const it of ln.items) {
        const text = style === "minimal" ? it.w.w : it.w.w.toUpperCase();
        const active = it.i === cur;
        const said = it.i <= cur;
        const visible = style === "karaoke" || style === "game" ? said : true;
        if (visible) {
          if (style === "box" && active) {
            const p = easeOutBack(Math.min(1, (local - it.w.start) / 0.1));
            ctx.save();
            ctx.translate(x + it.width / 2, y);
            ctx.scale(0.9 + 0.1 * p, 0.9 + 0.1 * p);
            roundRect(ctx, -it.width / 2 - size * 0.16, -size * 0.6, it.width + size * 0.32, size * 1.2, size * 0.22);
            ctx.fillStyle = BRAND;
            ctx.fill();
            ctx.fillStyle = "#fff";
            ctx.fillText(text, -it.width / 2, size * 0.03);
            ctx.restore();
          } else {
            ctx.lineWidth = size * 0.2;
            ctx.strokeStyle = "rgba(0,0,0,0.95)";
            ctx.strokeText(text, x, y);
            ctx.fillStyle =
              style === "minimal"
                ? said
                  ? "#ffffff"
                  : "rgba(255,255,255,0.55)"
                : active
                  ? style === "game"
                    ? PALETTES[this.project.style][2]
                    : EMPHASIS
                  : "#ffffff";
            ctx.fillText(text, x, y);
          }
        }
        x += it.width + space;
      }
    });
    ctx.restore();
  }

  private progress(t: number) {
    const { ctx, width: W } = this;
    ctx.fillStyle = this.sticker ? "rgba(17,17,17,0.12)" : "rgba(255,255,255,0.18)";
    ctx.fillRect(0, 0, W, 10);
    ctx.fillStyle = PALETTES[this.project.style][2];
    ctx.fillRect(0, 0, W * Math.min(1, t / Math.max(this.total, 0.01)), 10);
  }

  private watermark() {
    const { ctx, width: W, height: H } = this;
    ctx.save();
    ctx.globalAlpha = 0.75;
    ctx.fillStyle = this.sticker ? PAPER.ink : "#ffffff";
    ctx.font = `700 ${Math.round(W * 0.026)}px ${FONT}`;
    ctx.textAlign = "left";
    // Bottom-left, clear of the action buttons; in a reel above the caption.
    ctx.fillText(this.opts.brandName, this.reel ? W * 0.06 : 40, this.reel ? H * 0.715 : H - 44);
    ctx.restore();
  }
}

/* --------------------------------- helpers --------------------------------- */

interface Token {
  text: string;
  em: boolean;
}

/** "Váš web *prodává*" → tokens with the starred word emphasised. */
export function parseEmphasis(s: string): Token[] {
  return s
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (/^\*.+\*[.,!?…:;]*$/.test(w) ? { text: w.replace(/\*/g, ""), em: true } : { text: w.replace(/\*/g, ""), em: false }));
}

function layoutTokens(ctx: CanvasRenderingContext2D, tokens: Token[], maxW: number) {
  const space = ctx.measureText(" ").width;
  const lines: { tokens: Token[]; width: number }[] = [];
  let cur: { tokens: Token[]; width: number } = { tokens: [], width: 0 };
  for (const t of tokens) {
    const w = ctx.measureText(t.text).width;
    if (cur.tokens.length && cur.width + space + w > maxW) {
      lines.push(cur);
      cur = { tokens: [], width: 0 };
    }
    cur.width += (cur.tokens.length ? space : 0) + w;
    cur.tokens.push(t);
  }
  if (cur.tokens.length) lines.push(cur);
  return lines;
}

/** Numbers and long words carry the meaning — colour them in pop captions. */
function isKeyWord(w: string) {
  const clean = w.replace(/[^\p{L}\p{N}]/gu, "");
  return /\d/.test(clean) || clean.length >= 8;
}

/** Points of a beat for the sticker motion graphic: "A · B · C" in the on-screen
 * text, otherwise up to three short phrases from the voiceover. */
function beatItems(shot: Shot): string[] {
  const clean = (x: string) => x.replace(/\*/g, "").trim();
  const parts = clean(shot.onScreenText || "").split(/\s*[·•|\/]\s*|\s*,\s*/).filter(Boolean);
  if (parts.length >= 2) {
    // "Chyba #1 · #2 · #3" → "Chyba #1", "Chyba #2", "Chyba #3"
    const m = parts[0].match(/^(.*\S)\s+(#?\d+)$/);
    return parts.slice(0, 5).map((p, i) => (i > 0 && m && /^#?\d+$/.test(p) ? `${m[1]} ${p}` : p));
  }
  const phrases = clean(shot.voiceover || "")
    .split(/[.!?…;:—–]+|,\s+/)
    .map((p) => {
      const w = p.trim().split(/\s+/);
      return w.length > 6 ? `${w.slice(0, 6).join(" ")}…` : w.join(" ");
    })
    .filter((p) => p.length > 3);
  if (phrases.length) return phrases.slice(0, 3);
  return [clean(shot.onScreenText) || shot.description || "…"];
}

function easeOut(x: number) {
  return 1 - Math.pow(1 - x, 3);
}
function easeOutBack(x: number) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}
function hexA(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
export function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const w of text.split(/\s+/).filter(Boolean)) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width > maxW && cur) {
      out.push(cur);
      cur = w;
    } else cur = test;
  }
  if (cur) out.push(cur);
  return out;
}
