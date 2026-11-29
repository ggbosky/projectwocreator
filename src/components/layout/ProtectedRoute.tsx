import { KeyRound, LogOut, ShieldAlert } from "lucide-react";
import { useEffect } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { ChangePasswordForm } from "@/components/account/ChangePasswordForm";
import { Button } from "@/components/ui/button";
import { Wordmark } from "@/components/ui/logo";
import { useAuth } from "@/store/auth";
import { useData } from "@/store/data";
import { FullScreenLoader } from "./FullScreenLoader";

/** Activity tracking: any interaction refreshes the session; a periodic check
 * signs out after 30 min idle, at session expiry, or when the password changed elsewhere. */
function useSessionWatch(active: boolean) {
  const touch = useAuth((s) => s.touch);
  useEffect(() => {
    if (!active) return;
    let last = 0;
    const onActivity = () => {
      if (Date.now() - last < 15_000) return;
      last = Date.now();
      void touch();
    };
    const events = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));
    const onVisible = () => document.visibilityState === "visible" && void useAuth.getState().touch(false);
    document.addEventListener("visibilitychange", onVisible);
    // Check without refreshing activity: re-read the session only.
    const timer = window.setInterval(() => void useAuth.getState().touch(false), 60_000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, onActivity));
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, [active, touch]);
}

/** Shown instead of the app until the initial password is replaced. */
function ForcePasswordChange() {
  const { user, signOut } = useAuth();
  return (
    <div className="grid min-h-screen place-items-center bg-bg px-4">
      <div className="glass w-full max-w-[440px] rounded-2xl p-7 shadow-2xl">
        <Wordmark badge="Creator" />
        <h1 className="mt-7 flex items-center gap-2 text-2xl font-bold tracking-tight">
          <ShieldAlert className="size-6 text-brand" /> Nastavte si vlastní heslo
        </h1>
        <p className="mt-2 text-sm text-muted">
          {user?.fullName}, přihlásili jste se výchozím heslem. Než budete pokračovat, zvolte si nové — min. 10 znaků, písmena i číslice, bez vašeho jména.
        </p>
        <div className="mt-5">
          <ChangePasswordForm />
        </div>
        <Button variant="ghost" size="sm" className="mt-4" onClick={() => void signOut()}>
          <LogOut /> Odhlásit
        </Button>
        <p className="mt-3 flex items-center gap-1.5 text-[11px] text-subtle">
          <KeyRound className="size-3" /> Nové heslo platí na všech zařízeních a odhlásí ostatní přihlášení.
        </p>
      </div>
    </div>
  );
}

/**
 * Route guard: renders nothing of the app (not even the shell) until the user
 * is authenticated. Unauthenticated users are redirected to /login and sent
 * back to the originally requested URL after sign-in.
 */
export function ProtectedRoute() {
  const status = useAuth((s) => s.status);
  const mustChange = useAuth((s) => Boolean(s.user?.mustChangePassword));
  const location = useLocation();
  const { ready, load, clear } = useData();
  useSessionWatch(status === "authenticated");

  useEffect(() => {
    if (status === "authenticated" && !mustChange && !ready) void load();
    if (status === "unauthenticated") clear();
  }, [status, mustChange, ready, load, clear]);

  if (status === "loading") return <FullScreenLoader />;
  if (status !== "authenticated") {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  if (mustChange) return <ForcePasswordChange />;
  return <Outlet />;
}
