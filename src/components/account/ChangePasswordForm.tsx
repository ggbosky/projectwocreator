import { Eye, EyeOff, KeyRound } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { validateNewPassword } from "@/lib/passwords";
import { useAuth } from "@/store/auth";

/** Change own password (demo accounts and Supabase accounts). */
export function ChangePasswordForm({ onDone }: { onDone?: () => void }) {
  const user = useAuth((s) => s.user);
  const changePassword = useAuth((s) => s.changePassword);
  const demo = user?.mode === "demo";
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const strength = next ? (validateNewPassword(next, user?.email) ? "slabé" : next.length >= 12 && /[^a-zA-Z0-9]/.test(next) ? "silné" : "dobré") : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (next !== again) return setError("Nová hesla se neshodují.");
    const problem = validateNewPassword(next, user?.email);
    if (problem) return setError(problem);
    setBusy(true);
    try {
      const where = await changePassword(current, next);
      setCurrent("");
      setNext("");
      setAgain("");
      toast.success("Heslo změněno", {
        description: where === "browser" ? "Platí na tomto zařízení. Na jiných zařízeních zůstává staré heslo." : "Nové heslo platí všude, kde se do aplikace přihlašujete.",
      });
      onDone?.();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const type = show ? "text" : "password";
  return (
    <form onSubmit={submit} className="space-y-2.5">
      <input type="text" autoComplete="username" value={user?.email ?? ""} readOnly hidden />
      {demo && <Input icon={<KeyRound />} type={type} autoComplete="current-password" placeholder="Současné heslo" value={current} onChange={(e) => setCurrent(e.target.value)} />}
      <div className="relative">
        <Input icon={<KeyRound />} type={type} autoComplete="new-password" placeholder="Nové heslo" value={next} onChange={(e) => setNext(e.target.value)} className="pr-10" />
        <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-subtle hover:text-fg" aria-label={show ? "Skrýt hesla" : "Zobrazit hesla"}>
          {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
      <Input icon={<KeyRound />} type={type} autoComplete="new-password" placeholder="Nové heslo znovu" value={again} onChange={(e) => setAgain(e.target.value)} />
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-subtle">
          {strength ? (
            <>
              Síla: <b className={strength === "slabé" ? "text-danger" : strength === "dobré" ? "text-warning" : "text-success"}>{strength}</b>
            </>
          ) : (
            "Min. 10 znaků, písmena i číslice."
          )}
        </span>
        <Button type="submit" size="sm" loading={busy} disabled={(demo && !current) || !next || !again}>
          Změnit heslo
        </Button>
      </div>
      {error && <p className="rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger" role="alert">{error}</p>}
    </form>
  );
}
