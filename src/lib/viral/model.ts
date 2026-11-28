/**
 * Virální potenciál — data model, scoring and AI prompt.
 * Ported from the reference implementation (dhpostfabrika/web/viral.js) to TypeScript.
 * The result is an ESTIMATE (AI + in-browser measurement), not a real fMRI scan.
 */
import type { BrandProfile } from "@/lib/types";

export type RegionKey = "zrak" | "sluch" | "jazyk" | "pozornost" | "emoce" | "pamet" | "drift";

export interface Region {
  k: RegionKey;
  nazev: string;
  en: string;
  ik: string;
  cil: [number, number];
  popis: string;
  tip: string;
  ok: string;
  /** Higher is worse (focus drift). */
  zle?: boolean;
}

export const OBLASTI: Region[] = [
  { k: "zrak", nazev: "Zraková kůra", en: "Visual Cortex", ik: "👁️", cil: [55, 85], popis: "dění v obraze, pohyb, kontrast, tváře",
    tip: "Víc dění v obraze: střih každé 1–2 s, přiblížení, pohyb kamery a tvář hned v prvním záběru.", ok: "Obraz drží oči – udrž tempo i ve druhé polovině." },
  { k: "sluch", nazev: "Sluchová kůra", en: "Auditory Cortex", ik: "👂", cil: [45, 80], popis: "zvuk, hudba, hlas, dynamika",
    tip: "Výraznější zvuk: hudba s nástupem, efekty na střizích, hlas hned od 0:00 – žádné ticho na začátku.", ok: "Zvuk táhne – hlídej, ať hudba nepřebíjí hlas." },
  { k: "jazyk", nazev: "Jazyková síť", en: "Language Network", ik: "💬", cil: [40, 75], popis: "mluvené slovo a text na obrazovce",
    tip: "Chybí silná věta: otázka nebo tvrzení v prvních 2 s, titulky a krátký text na obrazovce.", ok: "Slovo a text fungují – drž věty krátké." },
  { k: "pozornost", nazev: "Řízení pozornosti", en: "Attention Control", ik: "🎯", cil: [60, 90], popis: "překvapení, napětí, otázky, změny",
    tip: "Otevři smyčku: nečekaný detail nebo otázka v 1. vteřině a slib, co divák uvidí na konci.", ok: "Napětí drží – nech odpověď až na konec." },
  { k: "emoce", nazev: "Emoce", en: "Amygdala", ik: "❤️", cil: [50, 85], popis: "silné emoce, konflikt, humor, nostalgie",
    tip: "Ukaž emoci: reakci klienta, před/po, humor nebo osobní příběh.", ok: "Emoce zabírá – postav na ní i konec videa." },
  { k: "pamet", nazev: "Paměť", en: "Hippocampus", ik: "🧩", cil: [45, 80], popis: "příběh, zapamatovatelnost, kotvy",
    tip: "Dej tomu příběh a kotvu: konkrétní číslo, jméno, výsledek – něco, co si divák zapamatuje a řekne dál.", ok: "Je si co zapamatovat – zakonči to jednou silnou větou." },
  { k: "drift", nazev: "Odbíhání myšlenek", en: "Focus Drift", ik: "💤", cil: [0, 35], popis: "nuda, opakování – čím víc, tím hůř", zle: true,
    tip: "Vyhoď hluchá místa: statické záběry a opakování zkrať, každé 3–4 s musí přijít nová informace.", ok: "Video nenudí – divák nemá kdy odbíhat." },
];

export const PLATFORMY = { reels: "Instagram Reels", shorts: "YouTube Shorts", tiktok: "TikTok", uvod: "úvod dlouhého YouTube videa" } as const;
export type PlatformKey = keyof typeof PLATFORMY;

export const MAX_DELKA = 180;

export interface Frame {
  t: number;
  data: string; // JPEG data URL, 480 px wide
}

export interface Measurement {
  delka: number;
  rozmer: { w: number; h: number };
  strihy: number[];
  pohyb: number[];
  hlasitost: number[] | null;
  snimky: Frame[];
  nahled: string;
}

export interface Risk {
  t: number;
  popis: string;
}

export interface LocalScore {
  hook: number;
  tempo: number;
  strihu10: number;
  rizika: Risk[];
  celkem: number;
}

export interface TimelinePoint {
  t: number;
  pozornost: number;
  zrak: number;
  sluch: number;
  jazyk: number;
  emoce: number;
  drift: number;
}

export interface Improvement {
  oblast: RegionKey | "obecne";
  co: string;
  proc: string;
  dopad: "vysoký" | "střední" | "nízký";
}

export interface AiAnswer {
  skore: number;
  hook: number;
  vrchol_hooku_s: number;
  udrzeni: number;
  oblasti: Record<RegionKey, number>;
  casova_osa: TimelinePoint[];
  momenty: { t: number; typ: "vrchol" | "pokles"; popis: string }[];
  shrnuti: string;
  silne: string[];
  slabe: string[];
  upravy: { cas: string; co: string }[];
  hooky: string[];
  tipy: Partial<Record<RegionKey, string>>;
  vylepseni: Improvement[];
  model?: string;
}

export interface ViralResult extends AiAnswer {
  id: string;
  rezim: string;
  lokal: LocalScore;
  delka: number;
  strihy: number[];
  hlasitost: number[] | null;
  nahled: string;
  nazev: string;
  cas: number;
  platforma: PlatformKey;
  tema: string;
}

/* --------------------------------- helpers --------------------------------- */

export const omez = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const prumer = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
export const cas = (s: number) => (!Number.isFinite(s) ? "–" : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`);

/* ------------------------------ local scoring ------------------------------ */

/** Score from measurement only (cuts, motion, sound). AI refines it later. */
export function lokalne(m: Measurement): LocalScore {
  const d = m.delka;
  const P = m.pohyb;
  const prvni2 = prumer(P.slice(0, 2));
  const strihyHook = m.strihy.filter((t) => t < 2.5).length;
  const zvuk0 = m.hlasitost ? prumer(m.hlasitost.slice(0, 1)) / (prumer(m.hlasitost) || 1) : 1;
  const hook = Math.round(omez(32 + Math.min(30, prvni2 * 900) + Math.min(2, strihyHook) * 9 + (m.hlasitost ? omez((zvuk0 - 0.6) * 30, -15, 12) : -8), 0, 100));
  const strihu10 = (m.strihy.length / Math.max(d, 1)) * 10;
  const tempo = Math.round(omez(100 - Math.abs(strihu10 - 4) * 13, 5, 100));
  const rizika: Risk[] = [];
  let od: number | null = null;
  for (let s = 0; s <= P.length; s++) {
    const klidne = s < P.length && P[s] < 0.012 && !m.strihy.some((t) => t >= s && t < s + 1);
    if (klidne && od === null) od = s;
    if (!klidne && od !== null) {
      if (s - od >= 4) rizika.push({ t: od, popis: `${s - od} s bez pohybu a bez střihu` });
      od = null;
    }
  }
  if (m.hlasitost) {
    od = null;
    for (let s = 0; s <= m.hlasitost.length; s++) {
      const ticho = s < m.hlasitost.length && m.hlasitost[s] < 0.06;
      if (ticho && od === null) od = s;
      if (!ticho && od !== null) {
        if (s - od >= 2) rizika.push({ t: od, popis: `${s - od} s ticho` });
        od = null;
      }
    }
  }
  const staticky = rizika.filter((r) => /pohybu/.test(r.popis)).reduce((s, r) => s + parseInt(r.popis, 10), 0) / Math.max(d, 1);
  return { hook, tempo, strihu10: +strihu10.toFixed(1), rizika, celkem: Math.round(0.5 * hook + 0.3 * tempo + 0.2 * (100 - staticky * 100)) };
}

/** Rough estimate from measurement only — clearly labelled "bez AI". */
export function jenMereni(m: Measurement, l: LocalScore): AiAnswer {
  const zv = m.hlasitost ? prumer(m.hlasitost) * 100 : 10;
  const po = omez(prumer(m.pohyb) * 1500, 5, 95);
  const osa = m.pohyb.map((p, t) => {
    const z = omez(p * 1500, 5, 95);
    const s = m.hlasitost ? (m.hlasitost[t] ?? 0) * 100 : 10;
    const riz = l.rizika.some((r) => t >= r.t && t < r.t + parseInt(r.popis, 10));
    return { t, pozornost: Math.round(omez(55 + z * 0.3 + s * 0.15 - (riz ? 25 : 0) - t * 0.4, 5, 98)), zrak: Math.round(z), sluch: Math.round(s), jazyk: 30, emoce: 30, drift: riz ? 70 : 30 };
  });
  return {
    skore: l.celkem,
    hook: l.hook,
    vrchol_hooku_s: 0,
    udrzeni: Math.round(omez(l.celkem * 0.9, 5, 95)),
    oblasti: { zrak: Math.round(po), sluch: Math.round(zv), jazyk: 30, pozornost: l.hook, emoce: 30, pamet: 30, drift: Math.round(omez(100 - l.celkem, 5, 95)) },
    casova_osa: osa,
    momenty: l.rizika.map((r) => ({ t: r.t, typ: "pokles" as const, popis: r.popis })),
    shrnuti: "Odhad jen z měření střihu, pohybu a zvuku (bez AI). Pro rozbor obsahu povolte Claude, nebo vložte Gemini klíč v Můj styl a AI.",
    silne: [],
    slabe: l.rizika.map((r) => `${cas(r.t)} – ${r.popis}`),
    upravy: [],
    hooky: [],
    tipy: {},
    vylepseni: [],
    model: "jen měření",
  };
}

/** AI + measurement: measurement keeps the score grounded when AI overshoots. */
export function combine(r: AiAnswer, m: Measurement, l: LocalScore, meta: { rezim: string; nazev: string; platforma: PlatformKey; tema: string }): ViralResult {
  const sk = (x: unknown) => Math.round(omez(Number(x) || 0, 0, 100));
  const onlyMeasure = r.model === "jen měření";
  return {
    ...r,
    ...meta,
    lokal: l,
    skore: sk(onlyMeasure ? r.skore : 0.78 * r.skore + 0.22 * l.celkem),
    hook: sk(onlyMeasure ? r.hook : 0.72 * r.hook + 0.28 * l.hook),
    udrzeni: sk(r.udrzeni),
    vrchol_hooku_s: Number(r.vrchol_hooku_s) || 0,
    oblasti: Object.fromEntries(OBLASTI.map((o) => [o.k, sk(r.oblasti?.[o.k])])) as Record<RegionKey, number>,
    casova_osa: (Array.isArray(r.casova_osa) ? r.casova_osa : []).filter((x) => Number.isFinite(x?.t)).sort((a, b) => a.t - b.t),
    momenty: Array.isArray(r.momenty) ? r.momenty : [],
    silne: Array.isArray(r.silne) ? r.silne : [],
    slabe: Array.isArray(r.slabe) ? r.slabe : [],
    upravy: Array.isArray(r.upravy) ? r.upravy : [],
    hooky: Array.isArray(r.hooky) ? r.hooky : [],
    tipy: r.tipy ?? {},
    vylepseni: Array.isArray(r.vylepseni) ? r.vylepseni : [],
    delka: m.delka,
    strihy: m.strihy,
    hlasitost: m.hlasitost,
    nahled: m.nahled,
    cas: Date.now(),
    id: `v${Date.now()}`,
  };
}

/* ------------------------------- AI contract ------------------------------- */

export const SCHEMA = (() => {
  const cislo = { type: "number" };
  const oblasti = { type: "object", properties: Object.fromEntries(OBLASTI.map((o) => [o.k, cislo])), required: OBLASTI.map((o) => o.k) };
  return {
    type: "object",
    properties: {
      skore: cislo,
      hook: cislo,
      vrchol_hooku_s: cislo,
      udrzeni: cislo,
      oblasti,
      casova_osa: {
        type: "array",
        items: { type: "object", properties: { t: cislo, pozornost: cislo, zrak: cislo, sluch: cislo, jazyk: cislo, emoce: cislo, drift: cislo }, required: ["t", "pozornost", "zrak", "sluch", "jazyk", "emoce", "drift"] },
      },
      momenty: { type: "array", items: { type: "object", properties: { t: cislo, typ: { type: "string", enum: ["vrchol", "pokles"] }, popis: { type: "string" } }, required: ["t", "typ", "popis"] } },
      shrnuti: { type: "string" },
      silne: { type: "array", items: { type: "string" } },
      slabe: { type: "array", items: { type: "string" } },
      upravy: { type: "array", items: { type: "object", properties: { cas: { type: "string" }, co: { type: "string" } }, required: ["cas", "co"] } },
      hooky: { type: "array", items: { type: "string" } },
      tipy: { type: "object", properties: Object.fromEntries(OBLASTI.map((o) => [o.k, { type: "string" }])), required: OBLASTI.map((o) => o.k) },
      vylepseni: {
        type: "array",
        items: {
          type: "object",
          properties: {
            oblast: { type: "string", enum: [...OBLASTI.map((o) => o.k), "obecne"] },
            co: { type: "string" },
            proc: { type: "string" },
            dopad: { type: "string", enum: ["vysoký", "střední", "nízký"] },
          },
          required: ["oblast", "co", "proc", "dopad"],
        },
      },
    },
    required: ["skore", "hook", "vrchol_hooku_s", "udrzeni", "oblasti", "casova_osa", "momenty", "shrnuti", "silne", "slabe", "upravy", "hooky", "tipy", "vylepseni"],
  };
})();

export function systemPrompt(platforma: PlatformKey, brand: BrandProfile) {
  return `Jsi model pro predikci pozornosti a virálního potenciálu videí (neuromarketing). Video posuzuješ jako průměrný divák na mobilu,
který scrolluje feed (${PLATFORMY[platforma]}) a během 1–2 sekund se rozhoduje, jestli zůstane.
Odhadni, jak by reagoval mozek průměrného diváka (poznatky o fMRI odezvách na video), hodnoty 0–100:
- zrak (zraková kůra): dění v obraze, pohyb, kontrast, tváře, změny záběrů
- sluch (sluchová kůra): zvuk, hudba, hlas, dynamika hlasitosti
- jazyk (jazyková síť): mluvené slovo a text na obrazovce, srozumitelnost
- pozornost (řízení pozornosti): překvapení, napětí, otevřené otázky, změny
- emoce (amygdala): silná emoce, konflikt, humor, nostalgie, drama
- pamet (hipokampus): příběh, zapamatovatelnost, konkrétní kotvy (čísla, jména, výsledky)
- drift (odbíhání myšlenek, default mode network): nuda, opakování, statické a hluché úseky – ČÍM VYŠŠÍ, TÍM HŮŘ
Hodnoť realisticky a kriticky: průměrné video má skóre 40–55, nad 75 jen výjimečně silné, pod 25 slabé. Nevymýšlej nic, co ve videu není.
skore = celkový virální potenciál; hook = síla prvních 1–3 s; vrchol_hooku_s = čas nejsilnějšího momentu v prvních 5 s;
udrzeni = odhad, kolik % diváků dokouká do konce; casova_osa = průběh po sekundách (u delších videí krok uveden v zadání);
momenty = 2–6 nejdůležitějších vrcholů a poklesů pozornosti s krátkým popisem, co se v tu chvíli děje;
upravy = 3–6 konkrétních úprav střihu s časem (např. "0:00–0:02"), hooky = 2 lepší varianty prvních 3 sekund (co ukázat + co říct / napsat);
tipy = pro každou oblast jedna konkrétní rada pro TOTO video, jak hodnotu zlepšit (u drift jak ho snížit), max 1 věta;
vylepseni = 3–5 nejdůležitějších změn seřazených od největšího dopadu na skóre: co udělat (konkrétně, s časem), proč, dopad.
Kontext kanálu: ${brand.name} – ${brand.description} Cílovka: ${brand.personas.map((p) => p.name).join(", ") || "malí podnikatelé"}. Piš česky, stručně a konkrétně.`;
}

export function taskPrompt(m: Measurement, l: LocalScore, withVideo: boolean, platforma: PlatformKey, tema: string) {
  const krokOsy = m.delka > 60 ? 2 : 1;
  return `${withVideo ? "Přiložené video" : `Přiložené snímky z videa (čas v sekundách je u každého v pořadí: ${m.snimky.map((s) => s.t).join(", ")})`}.
Platforma: ${PLATFORMY[platforma]}.${tema ? `\nO čem video je (od autora): ${tema}` : ""}
Délka: ${m.delka} s, rozlišení ${m.rozmer.w}×${m.rozmer.h}.
NAMĚŘENO v prohlížeči (spolehlivé, použij to):
- střihy v časech (s): ${m.strihy.join(", ") || "žádné"} (${l.strihu10} střihů na 10 s)
- pohyb v obraze po sekundách (0 = statický obraz, 0.05+ = hodně pohybu): ${m.pohyb.map((x) => x.toFixed(3)).join(", ")}
- hlasitost po sekundách (0–1, relativně): ${m.hlasitost ? m.hlasitost.map((x) => x.toFixed(2)).join(", ") : "video nemá zvuk"}
${l.rizika.length ? `- rizikové úseky: ${l.rizika.map((r) => `${cas(r.t)} ${r.popis}`).join("; ")}` : ""}
${withVideo ? "" : "Zvuk ani řeč neslyšíš – sluch a jazyk odhadni z naměřené hlasitosti a z textu na snímcích, opatrně.\n"}casova_osa: krok ${krokOsy} s, od 0 do ${Math.floor(m.delka)}.`;
}

/* ------------------------------ UI evaluation ------------------------------ */

export function uroven(ob: Region, h: number | undefined) {
  if (h == null) return { t: "–", c: "" as const };
  if (ob.zle) return h <= ob.cil[1] ? { t: "Nízké ✓", c: "ok" as const } : h <= ob.cil[1] + 20 ? { t: "Zvýšené", c: "warn" as const } : { t: "Vysoké", c: "bad" as const };
  return h >= ob.cil[0]
    ? h > ob.cil[1]
      ? { t: "Velmi silná", c: "ok" as const }
      : { t: "V cíli", c: "ok" as const }
    : h >= ob.cil[0] - 15
      ? { t: "Pod cílem", c: "warn" as const }
      : { t: "Slabá", c: "bad" as const };
}

export const mezera = (ob: Region, h: number) => (ob.zle ? Math.max(0, h - ob.cil[1]) : Math.max(0, ob.cil[0] - h));

export function scoreLabel(s: number) {
  return s >= 75 ? "Výborné" : s >= 65 ? "Silné" : s >= 45 ? "Průměrné" : s >= 30 ? "Slabší" : "Slabé";
}

export function improvements(v: ViralResult): Improvement[] {
  if (v.vylepseni?.length) return v.vylepseni.slice(0, 5);
  const o = v.oblasti;
  const z = OBLASTI.map((ob) => ({ ob, m: mezera(ob, o[ob.k]) }))
    .filter((x) => x.m > 0)
    .sort((a, b) => b.m - a.m)
    .map(({ ob, m }) => ({
      oblast: ob.k,
      co: v.tipy?.[ob.k] || ob.tip,
      proc: `${ob.nazev} ${o[ob.k]} % (cíl ${ob.zle ? `pod ${ob.cil[1]}` : `od ${ob.cil[0]}`} %)`,
      dopad: (m > 25 ? "vysoký" : m > 10 ? "střední" : "nízký") as Improvement["dopad"],
    }));
  const r = (v.lokal?.rizika || []).map((x) => ({ oblast: "drift" as const, co: `${cas(x.t)}: ${x.popis} – zkrať nebo přidej střih / zvuk`, proc: "naměřeno ve videu", dopad: "střední" as const }));
  return [...z, ...r].slice(0, 5);
}

/* --------------------------------- history -------------------------------- */

const HIST = "pw-viral-history";

export function loadHistory(): ViralResult[] {
  try {
    return JSON.parse(localStorage.getItem(HIST) ?? "[]") as ViralResult[];
  } catch {
    return [];
  }
}

export function saveToHistory(v: ViralResult): ViralResult[] {
  const h = loadHistory().filter((x) => x.id !== v.id);
  h.unshift(v);
  while (h.length > 15) h.pop();
  // Shrink until it fits in storage.
  while (h.length) {
    try {
      localStorage.setItem(HIST, JSON.stringify(h));
      break;
    } catch {
      h.pop();
    }
  }
  return h;
}

export function clearHistory() {
  try {
    localStorage.removeItem(HIST);
  } catch {
    /* storage unavailable */
  }
}
