import { formatDistanceToNow } from "date-fns";
import { cs } from "date-fns/locale";
import { CheckCircle2, RefreshCw, ShieldX } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { recentLogins, type LoginEvent } from "@/lib/passwords";
import { cn } from "@/lib/utils";

/** Sign-in audit: who signed in, when, from what, and failed attempts. */
export function LoginHistory() {
  const [events, setEvents] = useState<LoginEvent[] | null>(null);
  const [shared, setShared] = useState(false);
  const load = () => {
    setEvents(null);
    void recentLogins(25).then((r) => {
      setEvents(r.events);
      setShared(r.shared);
    });
  };
  useEffect(load, []);
  const failed = events?.filter((e) => !e.ok).length ?? 0;

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <div className="label">Poslední přihlášení {failed > 0 && <span className="ml-1 text-danger">· {failed} neúspěšných</span>}</div>
        <Button variant="ghost" size="icon-sm" onClick={load} aria-label="Obnovit"><RefreshCw /></Button>
      </div>
      <div className="max-h-64 space-y-1 overflow-y-auto">
        {events === null && <p className="text-xs text-subtle">Načítám…</p>}
        {events?.length === 0 && <p className="text-xs text-subtle">Zatím žádné záznamy.</p>}
        {events?.map((e, i) => (
          <div key={i} className={cn("flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs", e.ok ? "bg-elevated/40" : "bg-danger/10")}>
            {e.ok ? <CheckCircle2 className="size-3.5 shrink-0 text-success" /> : <ShieldX className="size-3.5 shrink-0 text-danger" />}
            <b className="capitalize">{e.username}</b>
            <span className="truncate text-subtle">{[e.reason, e.device].filter(Boolean).join(" · ")}</span>
            <span className="ml-auto shrink-0 text-subtle" title={new Date(e.at).toLocaleString("cs-CZ")}>
              {formatDistanceToNow(new Date(e.at), { addSuffix: true, locale: cs })}
            </span>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-subtle">{shared ? "Záznamy ze všech zařízení." : "Záznamy z tohoto prohlížeče."}</p>
    </div>
  );
}
