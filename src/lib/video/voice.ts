/**
 * Voice sources for reels:
 *  - ElevenLabs TTS (Supabase Edge Function `ai-voice`, exact word timings)
 *  - microphone recording per shot (where the browser allows it)
 *  - one uploaded voiceover, split into shots at its natural pauses
 */
import { env } from "@/lib/env";
import { toMediaItem } from "@/lib/media";
import { invokeFunction } from "@/lib/supabase";
import type { MediaItem, Shot, VoiceSettings, WordTiming } from "@/lib/types";
import { audioDuration, splitVoiceover } from "./speech";

/** Widely available ElevenLabs multilingual voices (Czech via eleven_multilingual_v2). */
export const VOICE_PRESETS: { id: string; name: string; desc: string }[] = [
  { id: "pNInz6obpgDQGcFmaJgB", name: "Adam", desc: "mužský, hluboký, sebevědomý" },
  { id: "TxGEqnHWrfWFTfGW9XjX", name: "Josh", desc: "mužský, mladý, energický" },
  { id: "onwK4e9ZLuTAKqWW03F9", name: "Daniel", desc: "mužský, klidný vypravěč" },
  { id: "EXAVITQu4vr4xnSDxMaL", name: "Sarah", desc: "ženský, přátelský" },
  { id: "XB0fDUnXU5powFXDhCwa", name: "Charlotte", desc: "ženský, výrazný" },
  { id: "21m00Tcm4TlvDq8ikWAM", name: "Rachel", desc: "ženský, klidný" },
];

export const DEFAULT_VOICE: VoiceSettings = { provider: "elevenlabs", voiceId: VOICE_PRESETS[0].id, voiceName: VOICE_PRESETS[0].name, speed: 1.05, stability: 0.45, style: 0.35 };

export const canGenerateVoice = () => env.authMode === "supabase";

export async function listVoices(): Promise<{ id: string; name: string }[]> {
  const r = await invokeFunction<{ voices: { id: string; name: string }[] }>("ai-voice", { action: "voices" });
  return r.voices;
}

/** TTS for one shot; neighbouring lines keep the intonation continuous across cuts. */
export async function generateShotVoice(shot: Shot, settings: VoiceSettings, prev?: string, next?: string): Promise<{ url: string; duration: number; words: WordTiming[] }> {
  const r = await invokeFunction<{ url: string; duration: number; words: WordTiming[] }>("ai-voice", {
    action: "tts",
    text: shot.voiceover,
    voiceId: settings.voiceId,
    speed: settings.speed,
    stability: settings.stability,
    style: settings.style,
    previousText: prev,
    nextText: next,
  });
  // Shift timings so the voice starts just after the cut.
  return { url: r.url, duration: r.duration, words: r.words.map((w) => ({ ...w, start: w.start + 0.12, end: w.end + 0.12 })) };
}

/** One voiceover for the whole video → slices per shot (natural pauses). */
export async function sliceVoiceover(file: File, shots: Shot[]): Promise<{ item: MediaItem; patches: Partial<Shot>[] }> {
  const { slices } = await splitVoiceover(file, shots.map((s) => s.voiceover));
  const item = await toMediaItem(file, file.name, "upload", ["voiceover"]);
  return {
    item,
    patches: slices.map((sl) => ({
      voiceUrl: item.url,
      voiceOffset: sl.offset,
      voiceDuration: sl.duration,
      words: undefined,
    })),
  };
}

/** A per-shot recording or uploaded clip. */
export async function shotVoiceFromBlob(blob: Blob, name: string): Promise<{ item: MediaItem; duration: number }> {
  const item = await toMediaItem(blob, name, "recording", ["voiceover"]);
  return { item, duration: await audioDuration(item.url) };
}
