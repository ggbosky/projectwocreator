/**
 * Voiceover with Google Gemini TTS straight from the browser, using the user's
 * own Gemini key (the same one as "Virální potenciál", stored only locally).
 * Default voice: Puck — the voice of the studio's own reels.
 */
import { geminiKey } from "@/lib/viral/ai";

export const GEMINI_VOICES = ["Puck", "Charon", "Kore", "Fenrir", "Aoede", "Orus", "Zephyr", "Leda"] as const;
export const DEFAULT_GEMINI_VOICE = "Puck";

// Newest first; older names stay as a fallback when a model is not available for the key.
const MODELS = ["gemini-3.8-flash-tts", "gemini-3.1-flash-tts-preview", "gemini-2.5-flash-preview-tts", "gemini-2.5-pro-preview-tts"];
const API = "https://generativelanguage.googleapis.com/v1beta/models";

export const hasGeminiVoice = () => Boolean(geminiKey());

/** One line of voiceover as a WAV blob. */
export async function geminiSpeak(text: string, voice = DEFAULT_GEMINI_VOICE): Promise<{ blob: Blob; duration: number }> {
  const key = geminiKey();
  if (!key) throw new Error("Chybí Gemini klíč — vložte ho v Nastavení (Gemini klíč pro Virální potenciál).");
  // Only the line itself: TTS models read any instruction prefix aloud.
  const prompt = text.trim();
  let lastErr = "";
  for (const model of MODELS) {
    const r = await fetch(`${API}/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
        },
      }),
    });
    if (r.status === 404 || r.status === 400) {
      lastErr = `${model}: ${r.status} ${(await r.text()).slice(0, 140)}`;
      continue;
    }
    if (!r.ok) throw new Error(`Gemini TTS ${r.status}: ${(await r.text()).slice(0, 160)}`);
    const data = await r.json();
    const part = data?.candidates?.[0]?.content?.parts?.find((p: { inlineData?: { data?: string } }) => p.inlineData?.data);
    if (!part) throw new Error("Gemini nevrátil zvuk.");
    const mime: string = part.inlineData.mimeType ?? "";
    const bytes = Uint8Array.from(atob(part.inlineData.data), (c) => c.charCodeAt(0));
    // Newer models answer with a whole WAV file, older ones with raw 16-bit PCM.
    const { pcm, rate } = unwrap(bytes, Number(/rate=(\d+)/.exec(mime)?.[1] ?? 24000));
    clean(pcm, rate);
    return { blob: wav(pcm, rate), duration: pcm.length / rate };
  }
  throw new Error(`Gemini TTS model není dostupný (${lastErr}).`);
}

/** Raw PCM as samples; a RIFF/WAV answer is opened at its "data" chunk so the header is never played as sound. */
function unwrap(bytes: Uint8Array, fallbackRate: number): { pcm: Int16Array; rate: number } {
  const tag = (o: number) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
  let start = 0;
  let end = bytes.length;
  let rate = fallbackRate;
  if (bytes.length > 12 && tag(0) === "RIFF" && tag(8) === "WAVE") {
    const v = new DataView(bytes.buffer);
    for (let o = 12; o + 8 <= bytes.length; ) {
      const size = v.getUint32(o + 4, true);
      if (tag(o) === "fmt ") rate = v.getUint32(o + 12, true);
      if (tag(o) === "data") {
        start = o + 8;
        end = Math.min(bytes.length, start + size);
        break;
      }
      o += 8 + size + (size & 1);
    }
  }
  const pcm = new Int16Array(Math.floor((end - start) / 2));
  const v = new DataView(bytes.buffer, start);
  for (let i = 0; i < pcm.length; i++) pcm[i] = v.getInt16(i * 2, true);
  return { pcm, rate };
}

/** Headroom (the model sometimes clips at full scale) and short fades, so shot cuts never click. */
function clean(pcm: Int16Array, rate: number) {
  let peak = 1;
  for (const x of pcm) peak = Math.max(peak, Math.abs(x));
  const gain = Math.min(1, 29000 / peak);
  const fade = Math.min(Math.round(rate * 0.012), pcm.length >> 2);
  for (let i = 0; i < pcm.length; i++) {
    const edge = Math.min(1, i / fade, (pcm.length - 1 - i) / fade);
    pcm[i] = Math.round(pcm[i] * gain * edge);
  }
}

/** 16-bit mono PCM → WAV. */
function wav(samples: Int16Array, rate: number) {
  const pcm = new Uint8Array(samples.buffer as ArrayBuffer);
  const h = new DataView(new ArrayBuffer(44));
  const str = (o: number, s: string) => [...s].forEach((c, i) => h.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  h.setUint32(4, 36 + pcm.length, true);
  str(8, "WAVE");
  str(12, "fmt ");
  h.setUint32(16, 16, true);
  h.setUint16(20, 1, true);
  h.setUint16(22, 1, true);
  h.setUint32(24, rate, true);
  h.setUint32(28, rate * 2, true);
  h.setUint16(32, 2, true);
  h.setUint16(34, 16, true);
  str(36, "data");
  h.setUint32(40, pcm.length, true);
  return new Blob([h.buffer, pcm], { type: "audio/wav" });
}
