/**
 * Speech timing helpers — keep picture, subtitles and voice in sync.
 *  - estimate how long a line takes to say (Czech reel pace)
 *  - word timings: exact (TTS alignment) or estimated from syllable-ish weights
 *  - split one recorded voiceover into shots at its natural pauses
 */
import type { Shot, WordTiming } from "@/lib/types";

/** Energetic reel delivery ≈ 14.5 characters per second in Czech (~2.6 words/s). */
const CHARS_PER_SECOND = 14.5;
const LEAD_IN = 0.12; // voice starts just after the cut (skill: lead the cut ~10 frames)
const TAIL = 0.25;

export function estimateSpeech(text: string, speed = 1): number {
  const t = text.trim();
  if (!t) return 0;
  const chars = t.replace(/\s+/g, " ").length;
  const pauses = (t.match(/[.!?…]/g)?.length ?? 0) * 0.18 + (t.match(/[,;:–—]/g)?.length ?? 0) * 0.08;
  return chars / (CHARS_PER_SECOND * speed) + pauses;
}

/** Shot length that fits its voiceover without rushing or dead air. */
export function fittedDuration(shot: Shot, speed = 1): number {
  const speech = shot.voiceDuration ?? estimateSpeech(shot.voiceover, speed);
  if (!speech) return shot.duration;
  return Math.max(1.2, Math.round((speech + LEAD_IN + TAIL) * 10) / 10);
}

export type Pace = "ok" | "fast" | "slow";
export function pace(shot: Shot): { pace: Pace; speech: number } {
  const speech = shot.voiceDuration ?? estimateSpeech(shot.voiceover);
  if (!speech) return { pace: "ok", speech: 0 };
  if (speech + LEAD_IN > shot.duration + 0.05) return { pace: "fast", speech };
  if (shot.duration - speech > 2.2) return { pace: "slow", speech };
  return { pace: "ok", speech };
}

/** Estimated word timings across `span` seconds, weighted by word length. */
export function estimateWords(text: string, span: number, offset = LEAD_IN): WordTiming[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length || span <= 0) return [];
  const weight = (w: string) => Math.max(2, w.replace(/[^\p{L}\p{N}]/gu, "").length) + (/[.!?…]$/.test(w) ? 3 : /[,;:]$/.test(w) ? 1.5 : 0);
  const total = words.reduce((s, w) => s + weight(w), 0);
  let t = offset;
  return words.map((w) => {
    const d = (weight(w) / total) * span;
    const timing = { w, start: t, end: t + d };
    t += d;
    return timing;
  });
}

/** Word timings for a shot: exact ones when we have them, otherwise estimated. */
export function shotWords(shot: Shot): WordTiming[] {
  if (shot.words?.length) return shot.words;
  const span = Math.min(shot.voiceDuration ?? estimateSpeech(shot.voiceover), Math.max(0.5, shot.duration - LEAD_IN - 0.1));
  return estimateWords(shot.voiceover, span);
}

/** Words from a TTS character alignment (ElevenLabs `with-timestamps`). */
export function wordsFromAlignment(chars: string[], starts: number[], ends: number[]): WordTiming[] {
  const out: WordTiming[] = [];
  let cur = "";
  let s = 0;
  let e = 0;
  chars.forEach((c, i) => {
    if (/\s/.test(c)) {
      if (cur) out.push({ w: cur, start: s, end: e });
      cur = "";
      return;
    }
    if (!cur) s = starts[i];
    cur += c;
    e = ends[i];
  });
  if (cur) out.push({ w: cur, start: s, end: e });
  return out;
}

/* ----------------------- splitting a whole voiceover ----------------------- */

export interface VoiceSlice {
  offset: number;
  duration: number;
}

/**
 * Finds the natural pauses in one recorded voiceover and splits it into as
 * many slices as there are shots, each close to that shot's share of the text.
 */
export async function splitVoiceover(file: Blob, texts: string[]): Promise<{ slices: VoiceSlice[]; total: number }> {
  const buf = await file.arrayBuffer();
  const Ctx = window.OfflineAudioContext || (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  const audio = await new Ctx(1, 44100, 44100).decodeAudioData(buf);
  const data = audio.getChannelData(0);
  const sr = audio.sampleRate;
  const total = audio.duration;
  const hop = Math.round(sr * 0.02); // 20 ms frames
  const rms: number[] = [];
  for (let i = 0; i < data.length; i += hop) {
    let e = 0;
    const end = Math.min(data.length, i + hop);
    for (let j = i; j < end; j += 2) e += data[j] * data[j];
    rms.push(Math.sqrt(e / Math.max(1, (end - i) / 2)));
  }
  const sorted = [...rms].sort((a, b) => a - b);
  const noise = sorted[Math.floor(sorted.length * 0.15)] ?? 0;
  const peak = sorted[Math.floor(sorted.length * 0.95)] ?? 1;
  const thr = noise + (peak - noise) * 0.12;

  // Speech start/end (trim leading/trailing silence).
  const first = Math.max(0, rms.findIndex((v) => v > thr));
  let last = rms.length - 1;
  while (last > first && rms[last] <= thr) last--;
  const speechStart = first * 0.02;
  const speechEnd = Math.min(total, (last + 1) * 0.02);

  // Candidate pauses: runs of ≥ 180 ms below threshold → their midpoint.
  const pauses: number[] = [];
  let run = -1;
  for (let i = first; i <= last; i++) {
    if (rms[i] <= thr) {
      if (run < 0) run = i;
    } else if (run >= 0) {
      if (i - run >= 9) pauses.push(((run + i) / 2) * 0.02);
      run = -1;
    }
  }

  // Expected boundaries from the text share of each shot; snap to nearest pause.
  const weights = texts.map((t) => Math.max(1, estimateSpeech(t)));
  const sum = weights.reduce((a, b) => a + b, 0);
  const span = speechEnd - speechStart;
  const cuts: number[] = [];
  let acc = 0;
  for (let i = 0; i < texts.length - 1; i++) {
    acc += weights[i];
    const expected = speechStart + (acc / sum) * span;
    const prev = cuts[cuts.length - 1] ?? speechStart;
    const near = pauses.filter((p) => p > prev + 0.4 && Math.abs(p - expected) < Math.max(0.8, span * 0.12)).sort((a, b) => Math.abs(a - expected) - Math.abs(b - expected))[0];
    cuts.push(near ?? expected);
  }
  const bounds = [Math.max(0, speechStart - 0.05), ...cuts, speechEnd + 0.05];
  return { slices: texts.map((_, i) => ({ offset: bounds[i], duration: Math.max(0.3, bounds[i + 1] - bounds[i]) })), total };
}

export async function audioDuration(url: string): Promise<number> {
  return new Promise((resolve) => {
    const a = new Audio();
    a.preload = "metadata";
    a.onloadedmetadata = () => resolve(Number.isFinite(a.duration) ? a.duration : 0);
    a.onerror = () => resolve(0);
    a.src = url;
    setTimeout(() => resolve(0), 8000);
  });
}
