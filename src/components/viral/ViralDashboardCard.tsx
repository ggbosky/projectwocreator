import { Brain as BrainIcon } from "lucide-react";
import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { loadHistory } from "@/lib/viral/model";
import { BrainCanvas } from "./BrainCanvas";

/** Dashboard card: small 3D brain with the last test's activations. */
export function ViralDashboardCard() {
  const navigate = useNavigate();
  const history = useMemo(() => loadHistory(), []);
  const last = history[0];
  return (
    <section className="card grid gap-4 overflow-hidden p-5 md:grid-cols-[220px_minmax(0,1fr)_240px]">
      <BrainCanvas small values={last?.oblasti ?? null} className="h-[200px]" />
      <div className="flex flex-col justify-center">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <BrainIcon className="size-5 text-brand" /> Virální potenciál
        </h2>
        {last ? (
          <>
            <p className="mt-1 truncate text-sm text-muted">
              Poslední test: <b className="text-fg">{last.nazev}</b>
            </p>
            <div className="mt-3 flex gap-6">
              {[
                [String(last.skore), "potenciál"],
                [String(last.hook), "hook"],
                [`${last.udrzeni}%`, "hold rate"],
              ].map(([v, l]) => (
                <div key={l}>
                  <div className="text-2xl font-black tabular-nums">{v}</div>
                  <div className="text-[11px] text-subtle">{l}</div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <p className="mt-1 text-sm text-muted">Nahrajte háček nebo Reel a AI odhadne, jak zabere: skóre, sílu prvních vteřin, udržení a kde lidi odcházejí.</p>
        )}
        <div className="mt-4">
          <Button size="sm" onClick={() => navigate("/viral")}>
            <BrainIcon /> Otestovat video
          </Button>
        </div>
      </div>
      <div className="text-sm">
        {history.length > 1 ? (
          <>
            <div className="label mb-2">Poslední testy</div>
            <ul className="space-y-1.5">
              {history.slice(0, 4).map((x) => (
                <li key={x.id} className="flex items-center gap-2">
                  {x.nahled ? <img src={x.nahled} alt="" className="h-8 w-6 rounded object-cover" /> : <span className="h-8 w-6 rounded bg-elevated" />}
                  <span className="min-w-0 flex-1 truncate text-muted">{x.nazev}</span>
                  <b className="tabular-nums">{x.skore}</b>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <div className="label mb-2">Jak na to</div>
            <ol className="list-inside list-decimal space-y-1 text-muted">
              <li>Nahrajte 2–3 verze stejného háčku</li>
              <li>Porovnejte skóre, hook a hold rate</li>
              <li>Použijte úpravy střihu od AI</li>
              <li>Ověřte to na skutečné retenci</li>
            </ol>
          </>
        )}
      </div>
    </section>
  );
}
