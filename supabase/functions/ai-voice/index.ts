// deno-lint-ignore-file no-explicit-any
import { enforceRateLimit, logActivity, requireMember } from "../_shared/auth.ts";
import { handler, HttpError, json } from "../_shared/cors.ts";
import { getSecret } from "../_shared/secrets.ts";

/**
 * Voiceover via ElevenLabs.
 *  - "voices": the account's voices (id, name, labels)
 *  - "tts":    text → MP3 with character timestamps → stored in the private "media"
 *              bucket; returns a signed URL, the duration and word timings so the
 *              video can sync subtitles and cuts to the actual voice.
 */
const API = "https://api.elevenlabs.io/v1";

function words(chars: string[], starts: number[], ends: number[]) {
  const out: { w: string; start: number; end: number }[] = [];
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

Deno.serve(
  handler(async (req) => {
    const caller = await requireMember(req, "editor");
    const body = await req.json();
    const key = await getSecret(caller.admin, "elevenlabs_api_key", "ELEVENLABS_API_KEY");
    if (!key) throw new HttpError(412, "Chybí ElevenLabs klíč — nastavte ho v Nastavení → API klíče.");

    if (body.action === "voices") {
      const r = await fetch(`${API}/voices`, { headers: { "xi-api-key": key } });
      if (!r.ok) throw new HttpError(502, `ElevenLabs ${r.status}`);
      const data = await r.json();
      return json({ voices: (data.voices ?? []).map((v: any) => ({ id: v.voice_id, name: v.name, labels: v.labels ?? {} })) });
    }

    if (body.action === "tts") {
      await enforceRateLimit(caller, "ai.voice", Number(Deno.env.get("VOICE_RATE_LIMIT_PER_HOUR") ?? 200));
      const text = String(body.text ?? "").trim().slice(0, 1200);
      if (!text) throw new HttpError(400, "Chybí text");
      const voiceId = String(body.voiceId ?? "");
      if (!/^[A-Za-z0-9]{10,40}$/.test(voiceId)) throw new HttpError(400, "Neplatný hlas");
      const r = await fetch(`${API}/text-to-speech/${voiceId}/with-timestamps?output_format=mp3_44100_128`, {
        method: "POST",
        headers: { "xi-api-key": key, "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          model_id: String(body.modelId || "eleven_multilingual_v2"),
          language_code: "cs",
          previous_text: body.previousText ? String(body.previousText).slice(-400) : undefined,
          next_text: body.nextText ? String(body.nextText).slice(0, 400) : undefined,
          voice_settings: {
            stability: Math.max(0, Math.min(1, Number(body.stability ?? 0.45))),
            similarity_boost: 0.8,
            style: Math.max(0, Math.min(1, Number(body.style ?? 0.35))),
            use_speaker_boost: true,
            speed: Math.max(0.7, Math.min(1.2, Number(body.speed ?? 1.05))),
          },
        }),
      });
      if (!r.ok) throw new HttpError(502, `ElevenLabs ${r.status}: ${(await r.text()).slice(0, 160)}`);
      const data = await r.json();
      const bytes = Uint8Array.from(atob(data.audio_base64), (c) => c.charCodeAt(0));
      const al = data.alignment ?? data.normalized_alignment ?? { characters: [], character_start_times_seconds: [], character_end_times_seconds: [] };
      const w = words(al.characters, al.character_start_times_seconds, al.character_end_times_seconds);
      const duration = w.length ? w[w.length - 1].end : 0;
      const path = `${caller.userId}/voice-${Date.now()}.mp3`;
      const { error } = await caller.admin.storage.from("media").upload(path, bytes, { contentType: "audio/mpeg" });
      if (error) throw new HttpError(500, error.message);
      const { data: signed } = await caller.admin.storage.from("media").createSignedUrl(path, 60 * 60 * 24 * 365);
      await logActivity(caller, "ai.voice", { chars: text.length });
      return json({ url: signed?.signedUrl, duration, words: w });
    }

    throw new HttpError(400, "Neznámá akce");
  }),
);
