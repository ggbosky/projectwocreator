// deno-lint-ignore-file no-explicit-any
import { claudeJson } from "../_shared/anthropic.ts";
import { enforceRateLimit, logActivity, requireMember } from "../_shared/auth.ts";
import { handler, HttpError, json } from "../_shared/cors.ts";
import { getSecret } from "../_shared/secrets.ts";

/**
 * Virální potenciál on the server.
 *  - Gemini (key in Vault / GEMINI_API_KEY): downloads the uploaded video from the private
 *    "media" bucket, sends it to Gemini Files API, asks for the JSON answer, then deletes the
 *    file at Google and in storage.
 *  - Otherwise Claude with the 14 frames measured in the browser.
 */
const MODELS = ["gemini-2.5-flash", "gemini-3.6-flash", "gemini-3.5-flash", "gemini-3.1-flash-lite"];
const G = "https://generativelanguage.googleapis.com";

/** Structured outputs need closed objects. */
function strict(schema: any): any {
  if (!schema || typeof schema !== "object") return schema;
  if (Array.isArray(schema)) return schema.map(strict);
  const out: any = { ...schema };
  if (out.type === "object" && out.properties) {
    out.properties = Object.fromEntries(Object.entries(out.properties).map(([k, v]) => [k, strict(v)]));
    out.required = Object.keys(out.properties);
    out.additionalProperties = false;
  }
  if (out.items) out.items = strict(out.items);
  return out;
}

async function geminiFile(key: string, bytes: ArrayBuffer, mime: string) {
  const start = await fetch(`${G}/upload/v1beta/files`, {
    method: "POST",
    headers: {
      "x-goog-api-key": key,
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(bytes.byteLength),
      "X-Goog-Upload-Header-Content-Type": mime,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ file: { display_name: "pw-viral" } }),
  });
  const url = start.headers.get("x-goog-upload-url");
  if (!start.ok || !url) throw new HttpError(502, `Nahrání do Gemini selhalo (${start.status})`);
  const up = await fetch(url, { method: "POST", headers: { "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize" }, body: bytes });
  let info = (await up.json()).file;
  for (let i = 0; info?.state === "PROCESSING" && i < 50; i++) {
    await new Promise((r) => setTimeout(r, 2500));
    info = await (await fetch(`${G}/v1beta/${info.name}`, { headers: { "x-goog-api-key": key } })).json();
  }
  if (!info || info.state !== "ACTIVE") throw new HttpError(502, "Gemini video nezpracovalo");
  return info as { name: string; uri: string };
}

async function geminiAnswer(key: string, fileUri: string, mime: string, body: any) {
  let err = "Gemini neodpovídá";
  for (const model of MODELS) {
    const res = await fetch(`${G}/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: body.system }] },
        contents: [{ role: "user", parts: [{ fileData: { mimeType: mime, fileUri } }, { text: body.taskVideo }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseJsonSchema: body.schema,
          temperature: 0.35,
          ...(body.long ? { mediaResolution: "MEDIA_RESOLUTION_LOW" } : {}),
        },
      }),
    });
    if (res.ok) {
      const data = await res.json();
      const text = (data.candidates?.[0]?.content?.parts || []).map((p: any) => p.text || "").join("");
      try {
        return { ...JSON.parse(text), model };
      } catch {
        err = "Gemini vrátil neplatnou odpověď";
        continue;
      }
    }
    if (res.status === 404 || res.status >= 500) continue;
    if (res.status === 429) {
      err = "Limit Gemini je vyčerpaný";
      continue;
    }
    err = `Gemini chyba ${res.status}`;
  }
  throw new HttpError(502, err);
}

Deno.serve(
  handler(async (req) => {
    const caller = await requireMember(req, "editor");
    await enforceRateLimit(caller, "ai.viral", Number(Deno.env.get("VIRAL_RATE_LIMIT_PER_HOUR") ?? 30));
    const body = await req.json();
    if (typeof body.system !== "string" || typeof body.taskFrames !== "string" || !body.schema) throw new HttpError(400, "Neplatné zadání");
    const path: string | undefined = typeof body.storagePath === "string" && body.storagePath.startsWith(`${caller.userId}/`) ? body.storagePath : undefined;

    try {
      const gkey = await getSecret(caller.admin, "gemini_api_key", "GEMINI_API_KEY");
      if (gkey && path) {
        const { data: blob, error } = await caller.admin.storage.from("media").download(path);
        if (!error && blob) {
          const file = await geminiFile(gkey, await blob.arrayBuffer(), String(body.mime || "video/mp4"));
          try {
            const answer = await geminiAnswer(gkey, file.uri, String(body.mime || "video/mp4"), body);
            await logActivity(caller, "ai.viral", { mode: "gemini" });
            return json({ answer, mode: "gemini" });
          } finally {
            await fetch(`${G}/v1beta/${file.name}`, { method: "DELETE", headers: { "x-goog-api-key": gkey } }).catch(() => undefined);
          }
        }
      }

      const akey = await getSecret(caller.admin, "anthropic_api_key", "ANTHROPIC_API_KEY");
      if (!akey) throw new HttpError(412, "Chybí Gemini i Anthropic klíč — nastavte jeden v Nastavení → API klíče.");
      const frames: string[] = Array.isArray(body.frames) ? body.frames.slice(0, 14).filter((f: unknown) => typeof f === "string" && (f as string).length < 400_000) : [];
      const content = [
        ...frames.map((data) => ({ type: "image", source: { type: "base64", media_type: "image/jpeg", data } })),
        { type: "text", text: body.taskFrames },
      ];
      const answer = await claudeJson<any>({ apiKey: akey, system: body.system, user: content, schema: strict(body.schema), effort: "medium" });
      await logActivity(caller, "ai.viral", { mode: "claude-frames" });
      return json({ answer: { ...answer, model: "claude" }, mode: "claude-frames" });
    } finally {
      if (path) await caller.admin.storage.from("media").remove([path]).catch(() => undefined);
    }
  }),
);
