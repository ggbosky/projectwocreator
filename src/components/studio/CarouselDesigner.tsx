import { ChevronLeft, ChevronRight, Copy, Download, ImagePlus, LibraryBig, Loader2, Sparkles } from "lucide-react";
import { MASCOT_HINT, MascotSelect, useMascot } from "@/components/media/MascotPicker";
import { MediaPicker } from "@/components/media/MediaPicker";
import { useData } from "@/store/data";
import { toMediaItem } from "@/lib/media";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { mediaStatus, submitMedia } from "@/lib/ai/service";
import { env } from "@/lib/env";
import type { GeneratedContent } from "@/lib/types";
import { cn, copyToClipboard, downloadFile } from "@/lib/utils";

import { type Images, renderCarouselSlide, type SlotKey, type Template, H, W } from "@/lib/graphics/carousel";

export function CarouselDesigner({ open, onOpenChange, output, brandName }: { open: boolean; onOpenChange: (o: boolean) => void; output: GeneratedContent; brandName: string }) {
  const slides = output.slides;
  const hasCompare = slides.some((s) => s.compare);
  const [tpl, setTpl] = useState<Template>(hasCompare ? "compare" : "paper");
  const fox = useMascot();
  const [i, setI] = useState(0);
  const [images, setImages] = useState<Images>({});
  const [busySlot, setBusySlot] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pendingSlot = useRef<SlotKey>("bg");
  const [tick, setTick] = useState(0);
  const [libSlot, setLibSlot] = useState<SlotKey | null>(null);
  const addMedia = useData((s) => s.addMedia);
  const redraw = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (open) {
      setI(0);
      setTpl(hasCompare ? "compare" : "paper");
    }
  }, [open, hasCompare]);

  useEffect(() => {
    const c = canvasRef.current;
    const slide = slides[i];
    if (!c || !slide) return;
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d")!;
    renderCarouselSlide(ctx, slide, slides.length, tpl, images[slide.index] ?? {}, brandName, redraw, fox.poses);
  }, [i, tpl, images, slides, brandName, tick, redraw, open, fox.poses]);

  const slide = slides[i];
  if (!slide) return null;
  const compareMode = tpl === "compare" && Boolean(slide.compare);
  const slots: { key: SlotKey; label: string; prompt?: string }[] = compareMode
    ? [
        { key: "then", label: slide.compare!.thenLabel, prompt: slide.compare!.thenPrompt },
        { key: "now", label: slide.compare!.nowLabel, prompt: slide.compare!.nowPrompt },
      ]
    : [{ key: "bg", label: "Pozadí", prompt: slide.imagePrompt }];

  const setSlot = (key: SlotKey, url: string) => setImages((m) => ({ ...m, [slide.index]: { ...m[slide.index], [key]: url } }));

  const aiImage = async (key: SlotKey, prompt?: string) => {
    if (!prompt) return toast.error("Slide nemá prompt pro obrázek");
    setBusySlot(key);
    try {
      const job = await submitMedia({ kind: "image", provider: "fal", model: "fal-ai/flux-pro/v1.1-ultra", prompt, aspect: compareMode ? "16:9" : "4:5" });
      for (let n = 0; n < 60; n++) {
        await new Promise((r) => setTimeout(r, 3000));
        const st = await mediaStatus({ ...job, kind: "image" });
        if (st.status === "done" && st.url) {
          setSlot(key, st.url);
          toast.success("Obrázek vygenerován");
          return;
        }
        if (st.status === "failed") throw new Error(st.error ?? "Generování selhalo");
      }
      throw new Error("Vypršel čas generování");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusySlot(null);
    }
  };

  const exportAll = async () => {
    setExporting(true);
    try {
      const c = document.createElement("canvas");
      c.width = W;
      c.height = H;
      const ctx = c.getContext("2d")!;
      let saved = 0;
      for (const s of slides) {
        renderCarouselSlide(ctx, s, slides.length, tpl, images[s.index] ?? {}, brandName, () => undefined, fox.poses);
        const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
        if (!blob) throw new Error("Obrázek se nepodařilo vytvořit (zablokovaný obrázek bez CORS?)");
        const name = `slide-${String(s.index).padStart(2, "0")}.png`;
        await addMedia([await toMediaItem(blob, name, "graphic", ["karusel"])]);
        if (await downloadFile(name, blob)) saved++;
      }
      toast.success(`Uloženo ${saved} slidů (PNG 1080×1350)`, { description: "Kopie jsou i v Knihovně médií." });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setExporting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="xl"
      title="Designer karuselu"
      description="Hotové slidy 1080×1350 připravené na Instagram. Přidejte vlastní fotky nebo AI obrázky."
      footer={
        <Button onClick={exportAll} loading={exporting}>
          <Download /> Uložit všechny slidy (PNG)
        </Button>
      }
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex flex-col items-center gap-3">
          <canvas ref={canvasRef} className="aspect-[4/5] w-full max-w-[420px] rounded-2xl border border-border shadow-xl" />
          <div className="flex items-center gap-3">
            <Button size="icon-sm" variant="outline" onClick={() => setI((x) => Math.max(0, x - 1))} disabled={i === 0} aria-label="Předchozí slide">
              <ChevronLeft />
            </Button>
            <span className="text-sm tabular-nums text-muted">
              {i + 1} / {slides.length}
            </span>
            <Button size="icon-sm" variant="outline" onClick={() => setI((x) => Math.min(slides.length - 1, x + 1))} disabled={i === slides.length - 1} aria-label="Další slide">
              <ChevronRight />
            </Button>
          </div>
        </div>
        <div className="space-y-4">
          <div>
            <div className="label mb-2">Šablona</div>
            <div className="grid grid-cols-2 gap-1.5">
              {(["paper", "ember", "clean", "compare"] as Template[]).map((t) => (
                <button key={t} onClick={() => setTpl(t)} className={cn("rounded-lg border px-2 py-2 text-xs font-medium", tpl === t ? "border-brand/60 bg-brand/10" : "border-border text-muted")}>
                  {t === "paper" ? "Papír (nálepky)" : t === "ember" ? "Tmavá" : t === "clean" ? "Světlá" : "Tehdy/dnes"}
                </button>
              ))}
            </div>
            {tpl === "compare" && !slide.compare && <p className="mt-2 text-xs text-subtle">Tento slide nemá dvojici tehdy/dnes — zobrazí se klasicky.</p>}
          </div>
          <div className="space-y-1.5 rounded-xl border border-border p-3 text-xs text-muted">
            <MascotSelect state={fox} label="Liška na slidech" />
            {!fox.images.length && <p className="text-[11px] text-subtle">{MASCOT_HINT}</p>}
          </div>
          {slots.map((s) => (
            <div key={s.key} className="space-y-2 rounded-xl border border-border p-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">{s.label}</span>
                {images[slide.index]?.[s.key] && <span className="text-xs text-success">✓ obrázek</span>}
              </div>
              {s.prompt && <p className="line-clamp-3 font-mono text-[11px] text-subtle">{s.prompt}</p>}
              <div className="flex flex-wrap gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    pendingSlot.current = s.key;
                    fileRef.current?.click();
                  }}
                >
                  <ImagePlus /> Nahrát
                </Button>
                <Button size="sm" variant="outline" onClick={() => setLibSlot(s.key)}>
                  <LibraryBig /> Knihovna
                </Button>
                {s.prompt && (
                  <Button size="sm" variant="outline" onClick={async () => (await copyToClipboard(`${s.prompt} --ar ${compareMode ? "16:9" : "4:5"}`)) && toast.success("Prompt zkopírován", { description: "Midjourney, ChatGPT, Gemini, Flux…" })}>
                    <Copy /> Prompt
                  </Button>
                )}
                {env.authMode === "supabase" && (
                  <Button size="sm" onClick={() => aiImage(s.key, s.prompt)} disabled={busySlot !== null}>
                    {busySlot === s.key ? <Loader2 className="animate-spin" /> : <Sparkles />} AI obrázek
                  </Button>
                )}
              </div>
            </div>
          ))}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              try {
                const [item] = await addMedia([await toMediaItem(f, f.name, "upload", ["karusel"])]);
                setSlot(pendingSlot.current, item.url);
              } catch (err) {
                toast.error((err as Error).message);
              }
            }}
          />
          <MediaPicker open={libSlot !== null} onOpenChange={(o) => !o && setLibSlot(null)} filter="image" onPick={(m) => libSlot && setSlot(libSlot, m.url)} />
          <p className="text-xs text-subtle">Tip: obrázek vygenerujte v jakékoli AI (prompt výše) a nahrajte ho sem — text, štítky a branding doplní designer.</p>
        </div>
      </div>
    </Dialog>
  );
}
