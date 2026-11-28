/**
 * Real, in-browser measurement of a video: motion per second, cuts, loudness
 * per second, 14 frames for the AI and a small preview. Nothing is uploaded.
 */
import { prumer, type Measurement } from "./model";

function seek(v: HTMLVideoElement, t: number) {
  return new Promise<void>((resolve) => {
    let done = false;
    const h = () => {
      if (done) return;
      done = true;
      v.removeEventListener("seeked", h);
      resolve();
    };
    v.addEventListener("seeked", h);
    v.currentTime = Math.min(t, Math.max(0, (v.duration || 0) - 0.05));
    setTimeout(h, 2000);
  });
}

function frame(v: HTMLVideoElement, width: number, quality = 0.72) {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = Math.round(width * (v.videoHeight / v.videoWidth || 16 / 9));
  c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", quality);
}

export async function measureVideo(file: File, url: string, report: (s: string) => void): Promise<Measurement> {
  const v = document.createElement("video");
  v.muted = true;
  v.playsInline = true;
  v.preload = "auto";
  v.src = url;
  await new Promise<void>((resolve, reject) => {
    v.onloadeddata = () => resolve();
    v.onerror = () => reject(new Error("Prohlížeč neumí tohle video přehrát (zkuste MP4/H.264)."));
    setTimeout(() => reject(new Error("Video se nenačetlo.")), 20000);
  });
  const delka = v.duration;
  if (!Number.isFinite(delka) || delka <= 0) throw new Error("Nepodařilo se zjistit délku videa.");

  // Picture: difference between frames (motion) and cuts.
  const krok = Math.max(0.5, delka / 220);
  const W = 64;
  const H = 36;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  let prev: Float32Array | null = null;
  const vzorky: { t: number; rozdil: number }[] = [];
  for (let t = 0; t < delka; t += krok) {
    await seek(v, t);
    ctx.drawImage(v, 0, 0, W, H);
    const d = ctx.getImageData(0, 0, W, H).data;
    const luma = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) luma[i] = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) / 255;
    let rozdil = 0;
    if (prev) {
      for (let i = 0; i < luma.length; i++) rozdil += Math.abs(luma[i] - prev[i]);
      rozdil /= luma.length;
    }
    vzorky.push({ t, rozdil });
    prev = luma;
    if (vzorky.length % 10 === 0) report(`Měřím obraz… ${Math.round((t / delka) * 100)} %`);
  }
  const sorted = vzorky.map((x) => x.rozdil).sort((a, b) => a - b);
  const med = sorted[Math.floor(sorted.length / 2)] || 0;
  const strihy = vzorky.filter((x, i) => i > 0 && x.rozdil > Math.max(0.12, med * 3)).map((x) => +x.t.toFixed(1));
  const sekund = Math.max(1, Math.ceil(delka));
  const pohyb = Array.from({ length: sekund }, (_, s) => {
    const v2 = vzorky.filter((x) => x.t >= s && x.t < s + 1 && !strihy.includes(+x.t.toFixed(1))).map((x) => x.rozdil);
    return +(v2.length ? prumer(v2) : 0).toFixed(4);
  });

  // Frames for preview and for AI that cannot watch video.
  report("Ukládám snímky…");
  const casy = [...new Set([0, 0.5, 1, 1.5, 2, 3, ...Array.from({ length: 9 }, (_, i) => 4 + ((delka - 4.5) * i) / 8)])].filter((t) => t < delka);
  const snimky = [];
  for (const t of casy) {
    await seek(v, t);
    snimky.push({ t: +t.toFixed(1), data: frame(v, 480) });
  }
  await seek(v, Math.min(1, delka / 2));
  const nahled = frame(v, 240, 0.7);
  const rozmer = { w: v.videoWidth, h: v.videoHeight };
  v.removeAttribute("src");
  v.load();

  // Sound: loudness per second.
  let hlasitost: number[] | null = null;
  try {
    report("Měřím zvuk…");
    const buf = await file.arrayBuffer();
    const Ctx = window.OfflineAudioContext || (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
    const actx = new Ctx(1, 44100, 44100);
    const audio = await actx.decodeAudioData(buf);
    const kan = audio.getChannelData(0);
    const sr = audio.sampleRate;
    const raw = Array.from({ length: sekund }, (_, s) => {
      let e = 0;
      let n = 0;
      for (let i = s * sr; i < Math.min(kan.length, (s + 1) * sr); i += 4) {
        e += kan[i] * kan[i];
        n++;
      }
      return n ? Math.sqrt(e / n) : 0;
    });
    const max = Math.max(...raw, 1e-6);
    hlasitost = raw.map((x) => +(x / max).toFixed(3));
    if (max < 0.003) hlasitost = null; // silence = no sound track
  } catch {
    hlasitost = null;
  }

  return { delka: +delka.toFixed(2), rozmer, strihy, pohyb, hlasitost, snimky, nahled };
}
