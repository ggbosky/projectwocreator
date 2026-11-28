import { AnimatePresence, motion } from "framer-motion";
import { Brain as BrainIcon, Copy, Film, History, Loader2, RotateCcw, Sparkles, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { BrainCanvas, type BrainHandle } from "@/components/viral/BrainCanvas";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/misc";
import { useEngine } from "@/lib/ai/useEngine";
import { cn, copyToClipboard } from "@/lib/utils";
import { canUseEdge, geminiKey } from "@/lib/viral/ai";
import { analyzeVideo } from "@/lib/viral/analyze";
import type { BrainView } from "@/lib/viral/brain";
import {
  cas,
  clearHistory,
  improvements,
  loadHistory,
  mezera,
  OBLASTI,
  omez,
  PLATFORMY,
  prumer,
  scoreLabel,
  uroven,
  type PlatformKey,
  type RegionKey,
  type ViralResult,
} from "@/lib/viral/model";
import { useData } from "@/store/data";

const TONE = { ok: "border-success/40 bg-success/[0.06]", warn: "border-warning/40 bg-warning/[0.06]", bad: "border-danger/40 bg-danger/[0.06]", "": "border-border" } as const;
const CHIP = { ok: "bg-success/15 text-success", warn: "bg-warning/15 text-warning", bad: "bg-danger/15 text-danger", "": "bg-elevated text-muted" } as const;
const VIEWS: [BrainView | "otacet", string][] = [
  ["predek", "Zepředu"],
  ["bok", "Zleva"],
  ["pravy", "Zprava"],
  ["shora", "Shora"],
  ["zezadu", "Zezadu"],
  ["otacet", "⟳ Otáčet"],
];

export default function ViralPage() {
  const brand = useData((s) => s.brand);
  const { engine } = useEngine();
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  const [platforma, setPlatforma] = useState<PlatformKey>("reels");
  const [tema, setTema] = useState("");
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ViralResult | null>(null);
  const [history, setHistory] = useState<ViralResult[]>(() => loadHistory());
  const [highlight, setHighlight] = useState<RegionKey | null>(null);
  const [live, setLive] = useState<Record<RegionKey, number> | null>(null);
  const [time, setTime] = useState<number | null>(null);
  const [activeView, setActiveView] = useState<string>("otacet");
  const [drag, setDrag] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const brainRef = useRef<BrainHandle>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const synced = Boolean(result && file && result.nazev === file.name && url);

  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  const pick = (f?: File | null) => {
    if (!f) return;
    if (!/^video\//.test(f.type) && !/\.(mp4|mov|webm|m4v|mkv)$/i.test(f.name)) return toast.error("Tohle není video.");
    setFile(f);
    setUrl(URL.createObjectURL(f));
    setResult(null);
    setError(null);
    setLive(null);
  };

  const run = async () => {
    if (!file || running) return;
    setRunning(true);
    setError(null);
    setResult(null);
    setProgress("Měřím video…");
    try {
      const r = await analyzeVideo({ file, url, platforma, tema, brand, report: setProgress, warn: (s) => toast.warning(s) });
      setResult(r);
      setHistory(loadHistory());
      toast.success(`Virální potenciál ${r.skore}/100`, { description: r.rezim });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRunning(false);
    }
  };

  // Brain and cards follow the playing video.
  const onTime = useCallback(() => {
    const v = videoRef.current;
    if (!v || !result || !synced || !result.casova_osa.length) return;
    const t = v.currentTime;
    setTime(t);
    if (v.paused && t === 0) return setLive(null);
    const b = result.casova_osa.reduce((a, c) => (Math.abs(c.t - t) < Math.abs(a.t - t) ? c : a), result.casova_osa[0]);
    setLive({ ...result.oblasti, zrak: b.zrak, sluch: b.sluch, jazyk: b.jazyk, emoce: b.emoce, drift: b.drift, pozornost: b.pozornost });
  }, [result, synced]);

  const seek = (t: number) => {
    const v = videoRef.current;
    if (!v || !synced) return;
    v.currentTime = t;
    void v.play().catch(() => undefined);
    v.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const values = live ?? result?.oblasti ?? null;

  const modeInfo = geminiKey()
    ? "✓ Gemini: AI video vidí i slyší."
    : canUseEdge()
      ? "AI běží na serveru (Gemini, nebo Claude se snímky)."
      : engine === "claude"
        ? "Claude: AI dostane 14 snímků z videa, zvuk se jen změří. Pro poslech videa vložte Gemini klíč v Můj styl a AI."
        : "Bez AI je to jen hrubé měření. Povolte Claude, nebo vložte Gemini klíč v Můj styl a AI.";

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Virální potenciál"
        title="Jak to"
        accent="zabere?"
        description="Nahrajte háček, Reel nebo úvod videa. Aplikace změří střih, pohyb a zvuk, AI odhadne odezvu mozku průměrného diváka a řekne, kde lidi odcházejí a co ve střihu zlepšit."
      />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[380px_minmax(0,1fr)]">
        {/* Input */}
        <div className="card h-fit space-y-4 p-5">
          <h2 className="font-semibold">Video</h2>
          {url ? (
            <div className="space-y-2">
              <video ref={videoRef} src={url} controls playsInline preload="metadata" onTimeUpdate={onTime} onSeeked={onTime} onEnded={() => setLive(null)} className="max-h-[420px] w-full rounded-xl bg-black" />
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setFile(null);
                  setUrl("");
                  setResult(null);
                  setLive(null);
                }}
              >
                <RotateCcw /> Jiné video
              </Button>
            </div>
          ) : (
            <button
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                pick(e.dataTransfer.files[0]);
              }}
              className={cn("flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed px-4 py-10 text-center transition-colors", drag ? "border-brand bg-brand/5" : "border-border hover:border-brand/50")}
            >
              <BrainIcon className="size-9 text-brand" />
              <b>Přetáhněte sem video</b>
              <span className="text-xs text-muted">nebo klikněte a vyberte – háček, Reel, Short nebo úvod videa. Na výšku i na šířku, ideálně 5–60 s (max 3 min).</span>
            </button>
          )}
          <input ref={fileRef} type="file" accept="video/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
          <Field label="Kam to půjde">
            <Select value={platforma} onChange={(e) => setPlatforma(e.target.value as PlatformKey)}>
              {Object.entries(PLATFORMY).map(([k, n]) => (
                <option key={k} value={k}>
                  {n}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="O čem to je (nepovinné)">
            <Input value={tema} onChange={(e) => setTema(e.target.value)} placeholder="např. redesign webu květinářství, před/po" />
          </Field>
          <Button className="w-full" size="lg" onClick={run} disabled={!file || running}>
            {running ? <Loader2 className="animate-spin" /> : <BrainIcon />} {running ? "Analyzuji…" : "Předpovědět virální potenciál"}
          </Button>
          {running && (
            <div className="space-y-1.5">
              <div className="h-1.5 overflow-hidden rounded-full bg-elevated">
                <motion.div className="h-full w-1/3 rounded-full bg-brand" animate={{ x: ["-100%", "300%"] }} transition={{ repeat: Infinity, duration: 1.3, ease: "easeInOut" }} />
              </div>
              <p className="text-xs text-muted">{progress}</p>
            </div>
          )}
          {error && <p className="rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
          <p className="text-xs text-subtle">
            {modeInfo} Video se nikam neukládá{canUseEdge() ? " (na server jen pro analýzu)" : ""}; Gemini ho při nahrání přes Files API smaže do 48 h.
          </p>
        </div>

        {/* Brain panel */}
        <div className="card relative overflow-hidden p-5">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-48 bg-[radial-gradient(60%_80%_at_50%_0%,rgb(var(--brand)/0.12),transparent)]" />
          <div className="relative flex items-start justify-between gap-4">
            <div className="w-36">
              <div className="h-2 rounded-full bg-[linear-gradient(90deg,#9e141a,#e63d29,#ff8019,#ffcc2e,#fff5a8)]" />
              <div className="mt-1 flex justify-between text-[10px] font-semibold tracking-wider text-subtle">
                <span>NÍZKÁ</span>
                <span>VYSOKÁ</span>
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11px] uppercase tracking-wider text-subtle">Virální potenciál</div>
              <div className="text-4xl font-black tabular-nums">
                {result ? result.skore : "–"}
                <span className="text-base font-semibold text-subtle">/100</span>
              </div>
              {result && (
                <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", CHIP[result.skore >= 65 ? "ok" : result.skore >= 45 ? "warn" : "bad"])}>
                  {scoreLabel(result.skore)}
                </span>
              )}
            </div>
          </div>
          <BrainCanvas ref={brainRef} values={values} highlight={highlight} className="-mt-6 h-[340px] md:h-[560px]" />
          <div className="relative flex flex-wrap justify-center gap-1.5">
            {VIEWS.map(([k, n]) => (
              <button
                key={k}
                onClick={() => {
                  const rotating = brainRef.current?.view(k);
                  setActiveView(k === "otacet" ? (rotating ? "otacet" : "") : k);
                }}
                className={cn("rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors", activeView === k ? "border-brand/60 bg-brand/10 text-fg" : "border-border text-muted hover:text-fg")}
              >
                {n}
              </button>
            ))}
          </div>
          <div className="relative mt-4 flex flex-wrap items-center gap-4 border-t border-border/70 pt-4">
            {result?.nahled && (
              <div className="relative h-16 w-12 overflow-hidden rounded-lg border border-border">
                <img src={result.nahled} alt="" className="h-full w-full object-cover" />
                <span className="absolute inset-x-0 bottom-0 bg-black/60 text-center text-[9px] text-white">{cas(result.delka)}</span>
              </div>
            )}
            <Metric label="Délka" value={result ? cas(result.delka) : "–"} />
            <Metric label="Hook Score" value={result ? String(result.hook) : "–"} sub={result && result.model !== "jen měření" ? `vrchol ${cas(result.vrchol_hooku_s)}` : undefined} />
            <Metric label="Hold Rate" value={result ? `${result.udrzeni} %` : "–"} />
          </div>
          <p className="relative mt-3 text-center text-[11px] text-subtle">
            Táhněte myší pro otočení · najeďte na oblast níže a mozek ji zvýrazní{synced ? " · při přehrávání se mozek mění s videem" : ""}
          </p>
        </div>
      </div>

      <AnimatePresence>
        {result && (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
            <Regions result={result} values={values ?? result.oblasti} onHover={setHighlight} />
            <div className="grid gap-6 xl:grid-cols-2">
              <Improvements result={result} onHover={setHighlight} />
              <Signals result={result} />
            </div>
            <section className="card p-5">
              <Head title="Křivka pozornosti" note={synced ? "klikněte na bod – video skočí na to místo, mozek se mění s videem" : "průběh odhadované pozornosti"} />
              <Curve result={result} time={synced ? time : null} onSeek={synced ? seek : undefined} />
            </section>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
              <Analysis result={result} onSeek={synced ? seek : undefined} />
              <HistoryCard history={history} current={result.id} onOpen={setResult} onClear={() => (clearHistory(), setHistory([]))} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {!result && history.length > 0 && (
        <HistoryCard
          history={history}
          current={null}
          onOpen={(r) => {
            setResult(r);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          onClear={() => (clearHistory(), setHistory([]))}
        />
      )}
    </div>
  );
}

function Metric({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-[90px]">
      <div className="text-[11px] uppercase tracking-wider text-subtle">{label}</div>
      <div className="text-xl font-bold tabular-nums">{value}</div>
      {sub && <div className="text-[11px] text-brand">{sub}</div>}
    </div>
  );
}

function Head({ title, note, right }: { title: ReactNode; note?: string; right?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="text-lg font-bold tracking-tight">{title}</h2>
      <div className="flex items-center gap-2">
        {note && <span className="text-xs text-subtle">{note}</span>}
        {right}
      </div>
    </div>
  );
}

function Spark({ result, k }: { result: ViralResult; k: RegionKey }) {
  const osa = result.casova_osa;
  if (!osa.length || !Number.isFinite((osa[0] as unknown as Record<string, number>)[k])) return null;
  const W = 120;
  const H = 30;
  const d = Math.max(osa[osa.length - 1].t, 1);
  const pts = osa.map((b) => `${((b.t / d) * W).toFixed(1)},${(H - 2 - (omez((b as unknown as Record<string, number>)[k], 0, 100) / 100) * (H - 4)).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-6 w-24 text-brand">
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Regions({ result, values, onHover }: { result: ViralResult; values: Record<RegionKey, number>; onHover: (k: RegionKey | null) => void }) {
  const o = result.oblasti;
  const best = OBLASTI.filter((x) => !x.zle).sort((a, b) => o[b.k] - o[a.k])[0];
  const worst = [...OBLASTI].sort((a, b) => mezera(b, o[b.k]) - mezera(a, o[a.k]))[0];
  return (
    <section className="card p-5" onMouseLeave={() => onHover(null)}>
      <Head title="Mozková odezva" note="7 oblastí · pruh = hodnota, světlá zóna = cíl pro krátká videa" />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {OBLASTI.map((ob) => {
          const h = Math.round(values[ob.k] ?? o[ob.k]);
          const u = uroven(ob, o[ob.k]);
          const tip = result.tipy?.[ob.k] || (mezera(ob, o[ob.k]) > 0 ? ob.tip : ob.ok);
          return (
            <div key={ob.k} onMouseEnter={() => onHover(ob.k)} title={ob.popis} className={cn("rounded-2xl border p-3.5 transition-colors", TONE[u.c])}>
              <div className="flex items-start gap-2.5">
                <span className="text-xl">{ob.ik}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{ob.nazev}</div>
                  <div className="text-[11px] text-subtle">{ob.en}</div>
                </div>
                <strong className="text-xl tabular-nums">{h}%</strong>
              </div>
              <div className="relative mt-3 h-2 rounded-full bg-elevated">
                <span className="absolute inset-y-0 rounded-full bg-fg/10" style={{ left: `${ob.cil[0]}%`, width: `${ob.cil[1] - ob.cil[0]}%` }} />
                <motion.span className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-[#e63d29] to-[#ffcc2e]" animate={{ width: `${omez(h, 0, 100)}%` }} transition={{ duration: 0.4 }} />
              </div>
              <div className="mt-2 flex items-center gap-2">
                <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", CHIP[u.c])}>{u.t}</span>
                <span className="text-[11px] text-subtle">cíl {ob.zle ? `pod ${ob.cil[1]}` : `${ob.cil[0]}–${ob.cil[1]}`} %</span>
                <span className="ml-auto">
                  <Spark result={result} k={ob.k} />
                </span>
              </div>
              <p className="mt-2 text-xs text-muted">💡 {tip}</p>
            </div>
          );
        })}
        <div className="flex flex-col justify-center gap-1 rounded-2xl border border-border bg-elevated/40 p-3.5 text-sm">
          <span className="text-[11px] text-subtle">Nejsilnější</span>
          <b>
            {best.ik} {best.nazev} · {o[best.k]} %
          </b>
          <span className="mt-2 text-[11px] text-subtle">Největší rezerva</span>
          <b>{mezera(worst, o[worst.k]) > 0 ? `${worst.ik} ${worst.nazev} · ${o[worst.k]} %` : "vše v cíli 👌"}</b>
        </div>
      </div>
    </section>
  );
}

function Improvements({ result, onHover }: { result: ViralResult; onHover: (k: RegionKey | null) => void }) {
  const list = improvements(result);
  const ob = (k: string) => OBLASTI.find((o) => o.k === k);
  return (
    <section className="card p-5" onMouseLeave={() => onHover(null)}>
      <Head title="🛠️ Co vylepšit" note="seřazeno podle dopadu na skóre" />
      {list.length ? (
        <ol className="space-y-2.5">
          {list.map((x, i) => (
            <li key={i} onMouseEnter={() => onHover(ob(x.oblast)?.k ?? null)} className="rounded-xl border border-border p-3 transition-colors hover:border-brand/40">
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", CHIP[x.dopad === "vysoký" ? "bad" : x.dopad === "střední" ? "warn" : ""])}>dopad: {x.dopad}</span>
                {ob(x.oblast) && (
                  <span className="text-xs text-muted">
                    {ob(x.oblast)!.ik} {ob(x.oblast)!.nazev}
                  </span>
                )}
              </div>
              <b className="text-sm">{x.co}</b>
              {x.proc && <p className="text-xs text-subtle">{x.proc}</p>}
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted">Všechny oblasti jsou v cíli. Zkuste 2–3 varianty háčku a porovnejte je v historii.</p>
      )}
    </section>
  );
}

function Signals({ result }: { result: ViralResult }) {
  const l = result.lokal;
  const osa = result.casova_osa;
  const staticke = l.rizika.filter((r) => /pohybu/.test(r.popis)).reduce((a, r) => a + parseInt(r.popis, 10), 0);
  const ticho = l.rizika.filter((r) => /ticho/.test(r.popis)).reduce((a, r) => a + parseInt(r.popis, 10), 0);
  let drop: { d: number; t: number } | null = null;
  for (let i = 1; i < osa.length; i++) {
    const d = osa[i - 1].pozornost - osa[i].pozornost;
    if (!drop || d > drop.d) drop = { d, t: osa[i].t };
  }
  const avg = osa.length ? Math.round(prumer(osa.map((b) => b.pozornost))) : null;
  const tiles: [string, string, string, "ok" | "warn" | "bad" | ""][] = [
    ["Tempo střihu", `${l.strihu10.toLocaleString("cs-CZ")} /10 s`, "ideál 2–6 střihů", l.strihu10 >= 2 && l.strihu10 <= 6 ? "ok" : "warn"],
    ["Síla začátku", String(l.hook), "pohyb + střih + zvuk v 0–2 s", l.hook >= 60 ? "ok" : l.hook >= 40 ? "warn" : "bad"],
    ["Statické úseky", `${staticke} s`, "bez pohybu a střihu", staticke ? (staticke >= 6 ? "bad" : "warn") : "ok"],
    ["Ticho", result.hlasitost ? `${ticho} s` : "–", result.hlasitost ? "úseky bez zvuku" : "video nemá zvuk", !result.hlasitost ? "bad" : ticho ? "warn" : "ok"],
    ["Průměrná pozornost", avg != null ? `${avg} %` : "–", "z křivky pozornosti", avg == null ? "" : avg >= 60 ? "ok" : avg >= 45 ? "warn" : "bad"],
    ["Největší pokles", drop && drop.d > 0 ? `−${Math.round(drop.d)} b.` : "–", drop && drop.d > 0 ? `v čase ${cas(drop.t)}` : "bez propadu", drop && drop.d > 15 ? "bad" : drop && drop.d > 7 ? "warn" : "ok"],
  ];
  return (
    <section className="card p-5">
      <Head title="📏 Signály z videa" note="naměřeno přímo z obrazu a zvuku" />
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3">
        {tiles.map(([n, v, p, c]) => (
          <div key={n} className={cn("rounded-xl border-l-4 bg-elevated/40 p-3", c === "ok" ? "border-l-success" : c === "warn" ? "border-l-warning" : c === "bad" ? "border-l-danger" : "border-l-border")}>
            <div className="text-[11px] text-subtle">{n}</div>
            <div className="text-lg font-bold tabular-nums">{v}</div>
            <div className="text-[11px] text-muted">{p}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

function Curve({ result, time, onSeek }: { result: ViralResult; time: number | null; onSeek?: (t: number) => void }) {
  const osa = result.casova_osa;
  const svgRef = useRef<SVGSVGElement>(null);
  const data = useMemo(() => {
    if (!osa.length) return null;
    const W = 900;
    const H = 200;
    const d = Math.max(result.delka, osa[osa.length - 1].t, 1);
    const x = (t: number) => (t / d) * W;
    const y = (p: number) => H - 14 - (omez(p, 0, 100) / 100) * (H - 30);
    const pts = osa.map((b) => `${x(b.t).toFixed(1)},${y(b.pozornost).toFixed(1)}`);
    const area = `M${x(osa[0].t)},${H - 14} L${pts.join(" L")} L${x(osa[osa.length - 1].t)},${H - 14} Z`;
    const sound = result.hlasitost ? result.hlasitost.map((h, t) => `${x(t + 0.5).toFixed(1)},${(H - 14 - h * 40).toFixed(1)}`).join(" ") : "";
    return { W, H, d, x, y, pts, area, sound };
  }, [osa, result.delka, result.hlasitost]);
  if (!data) return <p className="text-sm text-muted">Křivka není k dispozici.</p>;
  const { W, H, d, x, y, pts, area, sound } = data;
  return (
    <div>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className={cn("h-52 w-full", onSeek && "cursor-pointer")}
        onPointerDown={(e) => {
          if (!onSeek || (e.target as Element).closest("[data-moment]")) return;
          const r = svgRef.current!.getBoundingClientRect();
          onSeek(omez((e.clientX - r.left) / r.width) * d);
        }}
      >
        <defs>
          <linearGradient id="vpGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffc000" stopOpacity=".55" />
            <stop offset="1" stopColor="#b0121a" stopOpacity=".05" />
          </linearGradient>
        </defs>
        {[25, 50, 75].map((p) => (
          <line key={p} x1={0} x2={W} y1={y(p)} y2={y(p)} stroke="rgb(var(--border))" strokeDasharray="4 6" vectorEffect="non-scaling-stroke" />
        ))}
        {sound && <polyline points={sound} fill="none" stroke="rgb(var(--info))" strokeOpacity={0.5} strokeWidth={1} vectorEffect="non-scaling-stroke" />}
        <path d={area} fill="url(#vpGrad)" />
        <polyline points={pts.join(" ")} fill="none" stroke="#ff8019" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
        {result.strihy.map((t, i) => (
          <line key={i} x1={x(t)} x2={x(t)} y1={H - 12} y2={H - 2} stroke="rgb(var(--muted))" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
        ))}
        {result.momenty.map((m, i) => {
          const b = osa.reduce((a, c) => (Math.abs(c.t - m.t) < Math.abs(a.t - m.t) ? c : a), osa[0]);
          return (
            <g key={i} data-moment onClick={() => onSeek?.(m.t)} className="cursor-pointer">
              <circle cx={x(m.t)} cy={y(b.pozornost)} r={8} fill={m.typ === "pokles" ? "rgb(var(--danger))" : "rgb(var(--success))"} stroke="#fff" strokeWidth={2} vectorEffect="non-scaling-stroke" />
              <text x={x(m.t)} y={y(b.pozornost) - 14} textAnchor="middle" fontSize={13} fontWeight={700} fill="rgb(var(--fg))">
                {i + 1}
              </text>
              <title>
                {cas(m.t)} – {m.popis}
              </title>
            </g>
          );
        })}
        {time != null && <line x1={x(time)} x2={x(time)} y1={0} y2={H} stroke="rgb(var(--fg))" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />}
      </svg>
      <div className="mt-1 flex items-center justify-between text-[11px] text-subtle">
        <span>0:00</span>
        <span className="flex items-center gap-3">
          pozornost diváků
          <span className="flex items-center gap-1">
            <i className="inline-block h-0.5 w-4 bg-info/60" /> hlasitost
          </span>
          <span className="flex items-center gap-1">
            <i className="inline-block h-2.5 w-0.5 bg-muted" /> střih
          </span>
        </span>
        <span>{cas(d)}</span>
      </div>
    </div>
  );
}

function Analysis({ result, onSeek }: { result: ViralResult; onSeek?: (t: number) => void }) {
  const list = (a: string[]) => (a.length ? <ul className="list-inside list-disc space-y-1 text-sm text-muted">{a.map((x, i) => <li key={i}>{x}</li>)}</ul> : <p className="text-sm text-subtle">–</p>);
  return (
    <section className="card p-5">
      <Head title="✨ Rozbor a úpravy" right={<Badge tone="brand">{result.rezim}</Badge>} />
      <p className="text-sm">{result.shrnuti}</p>
      {result.momenty.length > 0 && (
        <>
          <h3 className="label mb-2 mt-5">Klíčové momenty</h3>
          <ol className="space-y-1.5">
            {result.momenty.map((m, i) => (
              <li key={i} className="flex items-start gap-2 text-sm">
                <button onClick={() => onSeek?.(m.t)} disabled={!onSeek} className="rounded-md bg-elevated px-1.5 py-0.5 font-mono text-xs font-semibold text-brand disabled:text-muted">
                  {cas(m.t)}
                </button>
                <span>
                  {m.typ === "pokles" ? "📉" : "📈"} {m.popis}
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <div>
          <h3 className="label mb-2">Co funguje</h3>
          {list(result.silne)}
        </div>
        <div>
          <h3 className="label mb-2">Co brzdí</h3>
          {list(result.slabe)}
        </div>
      </div>
      {result.upravy.length > 0 && (
        <>
          <h3 className="label mb-2 mt-5">Úpravy střihu</h3>
          <div className="space-y-1.5">
            {result.upravy.map((u, i) => (
              <div key={i} className="flex gap-3 rounded-lg bg-elevated/50 px-3 py-2 text-sm">
                <b className="shrink-0 font-mono text-brand">{u.cas}</b>
                <span>{u.co}</span>
              </div>
            ))}
          </div>
        </>
      )}
      {result.hooky.length > 0 && (
        <>
          <h3 className="label mb-2 mt-5">Lepší háček (první 3 s)</h3>
          <div className="grid gap-3 md:grid-cols-2">
            {result.hooky.map((h, i) => (
              <div key={i} className="rounded-xl border border-brand/30 bg-brand/[0.05] p-3">
                <b className="text-sm">Varianta {"AB"[i] ?? i + 1}</b>
                <p className="mt-1 text-sm text-muted">{h}</p>
                <Button size="sm" variant="ghost" className="mt-2" onClick={async () => (await copyToClipboard(h)) && toast.success("Zkopírováno 📋")}>
                  <Copy /> Kopírovat
                </Button>
              </div>
            ))}
          </div>
        </>
      )}
      <p className="mt-5 text-xs text-subtle">
        Odhad AI a měření, ne skutečné měření mozku (fMRI). Nejvíc řekne porovnání verzí stejného videa – a pak skutečná retence v Instagram Insights / YouTube Analytics.
      </p>
    </section>
  );
}

function HistoryCard({ history, current, onOpen, onClear }: { history: ViralResult[]; current: string | null; onOpen: (r: ViralResult) => void; onClear: () => void }) {
  const [confirm, setConfirm] = useState(false);
  if (!history.length) return null;
  const best = Math.max(...history.map((x) => x.skore));
  return (
    <section className="card h-fit p-5">
      <Head
        title={
          <span className="flex items-center gap-2">
            <History className="size-4 text-brand" /> Historie a verze
          </span>
        }
        note="porovnejte verze stejného videa"
        right={
          <Button size="sm" variant={confirm ? "danger" : "ghost"} onClick={() => (confirm ? (onClear(), setConfirm(false)) : setConfirm(true))}>
            <Trash2 /> {confirm ? "Opravdu?" : "Vymazat"}
          </Button>
        }
      />
      <div className="space-y-1.5">
        {history.map((x) => (
          <button
            key={x.id}
            onClick={() => onOpen(x)}
            className={cn("flex w-full items-center gap-3 rounded-xl border p-2 text-left transition-colors", x.id === current ? "border-brand/50 bg-brand/[0.07]" : "border-transparent hover:bg-elevated")}
          >
            {x.nahled ? <img src={x.nahled} alt="" className="h-12 w-9 rounded-md object-cover" /> : <Film className="size-9 text-subtle" />}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{x.nazev}</span>
              <span className="text-[11px] text-subtle">
                {new Date(x.cas).toLocaleString("cs-CZ", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })} · {PLATFORMY[x.platforma]}
              </span>
            </span>
            <span className="text-right">
              <b className={cn("block text-lg tabular-nums", x.skore === best && history.length > 1 && "text-brand")}>
                {x.skore}
                {x.skore === best && history.length > 1 && <Sparkles className="ml-1 inline size-3.5" />}
              </b>
              <span className="text-[10px] text-subtle">
                hook {x.hook} · hold {x.udrzeni}%
              </span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

