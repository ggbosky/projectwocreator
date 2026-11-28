/**
 * AI engines for the Virální potenciál module, tried in order:
 *  1. Gemini with the user's own key (browser) — watches AND listens to the video
 *  2. Supabase Edge Function `viral-predict` — Gemini (server key) or Claude with frames
 *  3. Claude in the claude.ai artifact (`sample` with images) — sees 14 frames, sound only measured
 *  4. Measurement only — clearly labelled "bez AI"
 */
import { env } from "@/lib/env";
import { useCapability } from "@/lib/runtime";
import { requireSupabase, invokeFunction } from "@/lib/supabase";
import { SCHEMA, type AiAnswer, type Measurement } from "./model";

const GEMINI_KEY = "pw-gemini-key";
const INLINE_MAX = 14 * 1024 * 1024;
const MODELS = ["gemini-2.5-flash", "gemini-3.6-flash", "gemini-3.5-flash", "gemini-3.1-flash-lite", "gemini-3.7-flash", "gemini-3.8-flash"];

export const geminiKey = () => {
  try {
    return (localStorage.getItem(GEMINI_KEY) || "").trim();
  } catch {
    return "";
  }
};
export const setGeminiKey = (k: string) => {
  try {
    if (k.trim()) localStorage.setItem(GEMINI_KEY, k.trim());
    else localStorage.removeItem(GEMINI_KEY);
  } catch {
    /* storage unavailable */
  }
};

export type Mode = "gemini" | "edge" | "claude-frames" | "measure";
export const MODE_LABEL: Record<Mode, string> = {
  gemini: "Gemini vidí i slyší video",
  edge: "AI na serveru",
  "claude-frames": "AI vidí snímky, zvuk jen naměřený",
  measure: "bez AI – jen měření",
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function gemini(path: string, body?: unknown, signal?: AbortSignal) {
  return fetch(`https://generativelanguage.googleapis.com/${path}`, {
    method: body ? "POST" : "GET",
    signal,
    headers: { "Content-Type": "application/json", "x-goog-api-key": geminiKey() },
    body: body ? JSON.stringify(body) : undefined,
  });
}

/** Large video → Gemini Files API (Google keeps the file 48 h, then deletes it). */
async function uploadToGemini(f: File, mime: string, report: (s: string) => void) {
  report("Nahrávám video do Gemini…");
  const start = await fetch("https://generativelanguage.googleapis.com/upload/v1beta/files", {
    method: "POST",
    headers: {
      "x-goog-api-key": geminiKey(),
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(f.size),
      "X-Goog-Upload-Header-Content-Type": mime,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ file: { display_name: "pw-viral" } }),
  });
  const url = start.headers.get("x-goog-upload-url");
  if (!start.ok || !url) throw new Error(`Nahrání videa do Gemini selhalo (${start.status}). Zkuste kratší nebo menší video (do 14 MB jde napřímo).`);
  const up = await fetch(url, { method: "POST", headers: { "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize" }, body: f });
  let info = (await up.json()).file;
  for (let i = 0; info?.state === "PROCESSING" && i < 60; i++) {
    report("Gemini zpracovává video…");
    await sleep(2500);
    info = await (await gemini(`v1beta/${info.name}`)).json();
  }
  if (!info || info.state !== "ACTIVE") throw new Error("Gemini video nezpracovalo – zkuste jiný formát (MP4).");
  return info.uri as string;
}

const toBase64 = (f: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1]);
    r.onerror = reject;
    r.readAsDataURL(f);
  });

export async function geminiVideo(f: File, m: Measurement, system: string, task: string, report: (s: string) => void): Promise<AiAnswer> {
  const mime = f.type || (/\.mov$/i.test(f.name) ? "video/quicktime" : "video/mp4");
  const part = f.size <= INLINE_MAX ? { inlineData: { mimeType: mime, data: await toBase64(f) } } : { fileData: { mimeType: mime, fileUri: await uploadToGemini(f, mime, report) } };
  const deadline = Date.now() + 300_000;
  let limit = false;
  let err: Error | null = null;
  for (const model of MODELS) {
    if (Date.now() > deadline - 5000) break;
    report("AI sleduje video…");
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), Math.min(150_000, deadline - Date.now()));
    let res: Response;
    try {
      res = await gemini(
        `v1beta/models/${model}:generateContent`,
        {
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts: [part, { text: task }] }],
          generationConfig: {
            responseMimeType: "application/json",
            responseJsonSchema: SCHEMA,
            temperature: 0.35,
            ...(m.delka > 60 ? { mediaResolution: "MEDIA_RESOLUTION_LOW" } : {}),
            ...(model.startsWith("gemini-2.5") ? { thinkingConfig: { thinkingBudget: 1024 } } : {}),
          },
        },
        stop.signal,
      );
    } catch (e) {
      clearTimeout(timer);
      err = (e as Error).name === "AbortError" ? new Error(`Model ${model} neodpověděl včas.`) : new Error("Gemini není z této stránky dostupné (síť nebo zabezpečení prohlížeče).");
      continue;
    }
    clearTimeout(timer);
    if (res.ok) {
      const data = await res.json();
      const text = (data.candidates?.[0]?.content?.parts || []).map((p: { text?: string }) => p.text || "").join("");
      try {
        const r = JSON.parse(text) as AiAnswer;
        r.model = model;
        return r;
      } catch {
        err = new Error("AI vrátila neplatnou odpověď.");
        continue;
      }
    }
    const body = await res.text();
    if (res.status === 404) continue;
    if (res.status === 429) {
      limit = true;
      continue;
    }
    if (res.status >= 500) {
      err = new Error(`Model ${model} je přetížený.`);
      continue;
    }
    if (/API key|API_KEY/i.test(body)) throw new Error("Neplatný Gemini klíč – zkontrolujte ho v Můj styl a AI.");
    err = new Error(`Gemini chyba ${res.status}: ${body.slice(0, 180)}`);
  }
  if (limit && !err) throw new Error("Dnešní bezplatný limit Gemini je vyčerpaný. Obnoví se ráno.");
  throw err || new Error("Gemini teď neodpovídá, zkuste to za chvíli.");
}

function dataUrlToBlob(d: string) {
  const [head, b64] = d.split(",");
  const mime = /data:([^;]+)/.exec(head)?.[1] ?? "image/jpeg";
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

const JSON_SHAPE = `Odpověz POUZE jedním JSON objektem s klíči: skore, hook, vrchol_hooku_s, udrzeni (čísla 0–100, vrchol v s),
oblasti {zrak, sluch, jazyk, pozornost, emoce, pamet, drift}, casova_osa [{t, pozornost, zrak, sluch, jazyk, emoce, drift}],
momenty [{t, typ: "vrchol"|"pokles", popis}], shrnuti, silne [], slabe [], upravy [{cas, co}], hooky [2 texty],
tipy {zrak, sluch, jazyk, pozornost, emoce, pamet, drift}, vylepseni [{oblast, co, proc, dopad: "vysoký"|"střední"|"nízký"}].`;

/** Claude inside the claude.ai artifact: sees the 14 frames. */
export async function claudeFrames(m: Measurement, system: string, task: string): Promise<AiAnswer | null> {
  const sample = await useCapability("sample");
  if (!sample) return null;
  const limits = await sample.limits().catch(() => ({ images: undefined }));
  const max = limits.images?.maxCount ?? 0;
  const frames = max ? m.snimky.slice(0, max).map((s) => dataUrlToBlob(s.data)) : [];
  const prompt = `${system}\n\n${task}\n${frames.length ? "" : "(Snímky nejsou k dispozici – hodnoť jen z naměřených dat, opatrně.)\n"}${JSON_SHAPE}`;
  const r = await sample.json<AiAnswer>(prompt, { modelTier: "default", images: frames.length ? frames : undefined });
  if (!r || typeof r !== "object" || !("oblasti" in r)) throw new Error("Claude vrátil neúplný výsledek, zkuste to znovu.");
  r.model = "claude";
  return r;
}

/** Supabase Edge Function: Gemini on the server (key in Vault) or Claude with frames. */
export async function edgePredict(f: File, m: Measurement, system: string, taskVideo: string, taskFrames: string, report: (s: string) => void): Promise<{ answer: AiAnswer; mode: Mode }> {
  let storagePath: string | undefined;
  if (f.size <= 60 * 1024 * 1024) {
    report("Odesílám video na server…");
    const sb = requireSupabase();
    const { data: u } = await sb.auth.getUser();
    storagePath = `${u.user?.id ?? "anon"}/viral-${Date.now()}.${(f.name.split(".").pop() || "mp4").toLowerCase()}`;
    const { error } = await sb.storage.from("media").upload(storagePath, f, { contentType: f.type || "video/mp4" });
    if (error) storagePath = undefined;
  }
  report("AI analyzuje video…");
  const res = await invokeFunction<{ answer: AiAnswer; mode: "gemini" | "claude-frames" }>("viral-predict", {
    system,
    taskVideo,
    taskFrames,
    schema: SCHEMA,
    storagePath,
    mime: f.type || "video/mp4",
    long: m.delka > 60,
    frames: m.snimky.map((s) => s.data.split(",")[1]),
  });
  return { answer: res.answer, mode: res.mode === "gemini" ? "gemini" : "claude-frames" };
}

export const canUseEdge = () => env.authMode === "supabase";
