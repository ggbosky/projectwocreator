import { Brain, Check, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { geminiKey, setGeminiKey } from "@/lib/viral/ai";

/**
 * Personal Gemini key for "Virální potenciál" (Gemini watches and listens to the video).
 * Stored only in this browser; requests go straight from the browser to Google.
 */
export function GeminiKeyCard() {
  const [has, setHas] = useState(Boolean(geminiKey()));
  const [value, setValue] = useState("");
  return (
    <section className="card p-5">
      <div className="mb-3 flex items-start gap-3">
        <span className="grid size-9 place-items-center rounded-xl bg-brand/10 text-brand">
          <Brain className="size-4" />
        </span>
        <div>
          <h2 className="font-semibold">Gemini klíč pro Virální potenciál</h2>
          <p className="text-sm text-muted">S klíčem AI video skutečně vidí i slyší. Zdarma na aistudio.google.com/apikey.</p>
        </div>
      </div>
      {has ? (
        <div className="flex items-center justify-between rounded-xl border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">
          <span className="flex items-center gap-2">
            <Check className="size-4" /> Klíč je uložený v tomto prohlížeči
          </span>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setGeminiKey("");
              setHas(false);
              toast.success("Gemini klíč odstraněn");
            }}
          >
            <Trash2 /> Odebrat
          </Button>
        </div>
      ) : (
        <div className="flex gap-2">
          <Input type="password" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} placeholder="AIza…" />
          <Button
            disabled={value.trim().length < 20}
            onClick={() => {
              setGeminiKey(value);
              setValue("");
              setHas(true);
              toast.success("Gemini klíč uložen");
            }}
          >
            Uložit
          </Button>
        </div>
      )}
      <p className="mt-3 text-xs text-subtle">
        Klíč zůstává jen v tomto prohlížeči (localStorage) a posílá se přímo Googlu — použijte proto klíč jen s bezplatným limitem. V náhledu uvnitř Claude prohlížeč spojení s Googlem nepovolí; tam aplikace použije Claude se snímky z videa. V ostrém režimu můžete klíč místo toho uložit bezpečně na server (Nastavení → API klíče).
      </p>
    </section>
  );
}
