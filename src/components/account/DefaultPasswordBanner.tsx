import { KeyRound, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { getStoredPassword } from "@/lib/passwords";
import { useAuth } from "@/store/auth";
import { ChangePasswordForm } from "./ChangePasswordForm";

/** Reminds demo users who still sign in with the shared default password. */
export function DefaultPasswordBanner() {
  const user = useAuth((s) => s.user);
  const [show, setShow] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    if (user?.mode !== "demo") return;
    void getStoredPassword(user.email).then((s) => alive && setShow(!s));
    return () => {
      alive = false;
    };
  }, [user]);

  if (!show) return null;
  return (
    <>
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-warning/40 bg-warning/10 p-3 pl-4 text-sm">
        <KeyRound className="size-4 shrink-0 text-warning" />
        <span className="flex-1">
          <b>Používáte výchozí heslo.</b> <span className="text-muted">Změňte si ho na vlastní, ať se pod vaším jménem nepřihlásí nikdo jiný.</span>
        </span>
        <Button size="sm" onClick={() => setOpen(true)}>
          Změnit heslo
        </Button>
        <button onClick={() => setShow(false)} className="rounded-lg p-1 text-subtle hover:bg-elevated" aria-label="Skrýt">
          <X className="size-4" />
        </button>
      </div>
      <Dialog open={open} onOpenChange={setOpen} size="sm" title="Změna hesla" description={`Účet: ${user?.fullName}`}>
        <ChangePasswordForm
          onDone={() => {
            setOpen(false);
            setShow(false);
          }}
        />
      </Dialog>
    </>
  );
}
