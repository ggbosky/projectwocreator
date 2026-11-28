import type { BrandProfile } from "@/lib/types";
import { canUseEdge, claudeFrames, edgePredict, geminiKey, geminiVideo, MODE_LABEL, type Mode } from "./ai";
import { measureVideo } from "./measure";
import { cas, combine, jenMereni, lokalne, MAX_DELKA, saveToHistory, systemPrompt, taskPrompt, type AiAnswer, type PlatformKey, type ViralResult } from "./model";

export interface AnalyzeOptions {
  file: File;
  url: string;
  platforma: PlatformKey;
  tema: string;
  brand: BrandProfile;
  report: (s: string) => void;
  warn: (s: string) => void;
}

/** Measure → AI (best available engine, with fallbacks) → combine → history. */
export async function analyzeVideo({ file, url, platforma, tema, brand, report, warn }: AnalyzeOptions): Promise<ViralResult> {
  const m = await measureVideo(file, url, report);
  if (m.delka > MAX_DELKA) throw new Error(`Video má ${cas(m.delka)} – maximum je ${cas(MAX_DELKA)}. Testujte hlavně úvod (prvních 15–60 s).`);
  const l = lokalne(m);
  const system = systemPrompt(platforma, brand);
  const taskVideo = taskPrompt(m, l, true, platforma, tema);
  const taskFrames = taskPrompt(m, l, false, platforma, tema);

  let answer: AiAnswer | null = null;
  let mode: Mode = "measure";

  if (geminiKey()) {
    try {
      answer = await geminiVideo(file, m, system, taskVideo, report);
      mode = "gemini";
    } catch (e) {
      warn(`Gemini: ${(e as Error).message} Zkouším další AI.`);
    }
  }
  if (!answer && canUseEdge()) {
    try {
      const r = await edgePredict(file, m, system, taskVideo, taskFrames, report);
      answer = r.answer;
      mode = r.mode;
    } catch (e) {
      warn(`Server: ${(e as Error).message}`);
    }
  }
  if (!answer) {
    try {
      report("AI prohlíží snímky z videa…");
      const r = await claudeFrames(m, system, taskFrames);
      if (r) {
        answer = r;
        mode = "claude-frames";
      }
    } catch (e) {
      const code = (e as { code?: string }).code;
      warn(code === "not_granted" ? "Přístup ke Claude nebyl povolen – zobrazuji jen měření." : `Claude: ${(e as Error).message ?? "chyba"}`);
    }
  }
  if (!answer) {
    answer = jenMereni(m, l);
    mode = "measure";
  }

  const result = combine(answer, m, l, { rezim: MODE_LABEL[mode], nazev: file.name, platforma, tema });
  saveToHistory(result);
  return result;
}
