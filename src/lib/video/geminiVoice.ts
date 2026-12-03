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
  const prompt = `Přečti česky, přirozeně, svižně a přátelsky jako tvůrce krátkých videí na sociálních sítích:\n${text}`;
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
    const rate = Number(/rate=(\d+)/.exec(mime)?.[1] ?? 24000);
    const pcm = Uint8Array.from(atob(part.inlineData.data), (c) => c.charCodeAt(0));
    return { blob: wav(pcm, rate), duration: pcm.length / 2 / rate };
  }
  throw new Error(`Gemini TTS model není dostupný (${lastErr}).`);
}

/** 16-bit mono PCM → WAV. */
function wav(pcm: Uint8Array, rate: number) {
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
  return new Blob([h.buffer, pcm as Uint8Array<ArrayBuffer>], { type: "audio/wav" });
}
