import { AnimatePresence, motion } from "framer-motion";
import {
  KeyRound,
  Lock,
  LogOut,
  Menu,
  Moon,
  Search,
  Sun,
  X,
} from "lucide-react";
import { useEffect } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Wordmark } from "@/components/ui/logo";
import { Tip } from "@/components/ui/misc";
import { cn } from "@/lib/utils";
import { useAuth } from "@/store/auth";
import { useData } from "@/store/data";
import { useUi } from "@/store/ui";
import { CommandPalette } from "./CommandPalette";
import { NAV_ITEMS, NAV_SECTIONS } from "./nav";
import { useEngine } from "@/lib/ai/useEngine";


function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const content = useData((s) => s.content);
  const brand = useData((s) => s.brand);
  const user = useAuth((s) => s.user);
  const signOut = useAuth((s) => s.signOut);
  const { engine } = useEngine();
  const location = useLocation();
  const navigate = useNavigate();
  const search = new URLSearchParams(location.search);
  const concepts = content.filter((c) => c.status !== "published").length;
  const styleName = brand.tone.length ? brand.tone[0] : "výchozí";
  const aiName = engine === "edge" ? "Claude Opus 5.5" : engine === "claude" ? "Claude" : engine === "local" ? "vypnuto" : "…";

  return (
    <div className="flex h-full flex-col">
      <div className="px-5 pb-2 pt-4">
        <Wordmark />
      </div>
      <nav className="no-scrollbar flex-1 overflow-y-auto px-3 pb-3">
        {NAV_SECTIONS.map((section) => (
          <div key={section.title} className="mt-1.5 first:mt-0">
            <div className="px-3 pb-1 pt-2 text-[11px] font-bold uppercase tracking-[0.14em] text-subtle">{section.title}</div>
            <div className="space-y-0.5">
              {section.items.map((item) => {
                const active = item.match(location.pathname, search);
                const Icon = item.icon;
                const count = item.count === "concepts" ? concepts : 0;
                return (
                  <Link
                    key={item.id}
                    to={item.to}
                    onClick={onNavigate}
                    className={cn(
                      "group relative flex items-center gap-3 rounded-xl px-3 py-[6px] transition-colors",
                      active ? "text-fg" : "text-fg/85 hover:bg-elevated/70",
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId="nav-active"
                        className="absolute inset-0 rounded-xl border border-brand/25 bg-brand/[0.13]"
                        transition={{ type: "spring", bounce: 0.15, duration: 0.4 }}
                      />
                    )}
                    <Icon className={cn("relative z-10 size-[18px] shrink-0", active ? "text-brand" : "text-muted group-hover:text-fg")} strokeWidth={1.8} />
                    <span className="relative z-10 min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold leading-tight">{item.label}</span>
                      <span className="block truncate text-[11.5px] leading-tight text-subtle">{item.sub}</span>
                    </span>
                    {count > 0 && <span className="relative z-10 rounded-md bg-elevated px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-muted">{count}</span>}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
      <div className="space-y-1.5 border-t border-border/70 px-3 py-2.5">
        <Pill dot="bg-warning" tone="border-warning/50 text-warning" onClick={() => (navigate("/brand"), onNavigate?.())} title="Tón komunikace z Brand Brain">
          Styl: {styleName}
        </Pill>
        <Pill dot={engine === "local" ? "bg-subtle" : "bg-success"} tone={engine === "local" ? "border-border text-muted" : "border-success/50 text-success"} onClick={() => (navigate("/settings"), onNavigate?.())} title="Která AI právě běží">
          AI: {aiName}
        </Pill>
        <Pill
          icon={<Lock className="size-3" />}
          tone="border-border text-muted hover:text-fg"
          title={user ? `Odhlásit ${user.email}` : "Odhlásit"}
          onClick={async () => {
            await signOut();
            toast.success("Byli jste odhlášeni");
            navigate("/login", { replace: true });
          }}
        >
          Odhlásit
        </Pill>
      </div>
    </div>
  );
}

function Pill({ children, dot, icon, tone, onClick, title }: { children: React.ReactNode; dot?: string; icon?: React.ReactNode; tone: string; onClick: () => void; title?: string }) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={cn("flex w-full items-center gap-2 rounded-full border px-3 py-1.5 text-left font-mono text-[11px] font-semibold uppercase tracking-[0.08em] transition-colors hover:bg-elevated/60", tone)}
    >
      {dot && <span className={cn("size-1.5 shrink-0 rounded-full", dot)} />}
      {icon}
      <span className="truncate">{children}</span>
    </button>
  );
}

export function AppShell() {
  const { sidebarOpen, setSidebar, setCommand, theme, toggleTheme } = useUi();
  const signOut = useAuth((s) => s.signOut);
  const user = useAuth((s) => s.user);
  const location = useLocation();
  const navigate = useNavigate();
  const error = useData((s) => s.error);
  const current = NAV_ITEMS.find((n) => n.match(location.pathname, new URLSearchParams(location.search)));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommand(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setCommand]);

  useEffect(() => {
    if (error) toast.error(`Načtení dat selhalo: ${error}`);
  }, [error]);

  return (
    <div className="relative flex min-h-screen">
      <div className="ember-glow pointer-events-none fixed inset-x-0 top-0 h-[420px]" />

      {/* Desktop sidebar */}
      <aside className="glass sticky top-0 z-30 hidden h-screen w-64 shrink-0 border-y-0 border-l-0 lg:block">
        <SidebarContent />
      </aside>

      {/* Mobile drawer */}
      <AnimatePresence>
        {sidebarOpen && (
          <>
            <motion.div
              className="fixed inset-0 z-40 bg-black/60 lg:hidden"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSidebar(false)}
            />
            <motion.aside
              className="fixed inset-y-0 left-0 z-50 w-72 border-r border-border bg-surface lg:hidden"
              initial={{ x: -300 }}
              animate={{ x: 0 }}
              exit={{ x: -300 }}
              transition={{ type: "spring", bounce: 0, duration: 0.35 }}
            >
              <button className="absolute right-3 top-5 rounded-lg p-1.5 text-subtle hover:bg-elevated" onClick={() => setSidebar(false)} aria-label="Zavřít menu">
                <X className="size-4" />
              </button>
              <SidebarContent onNavigate={() => setSidebar(false)} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        <header className="glass sticky top-0 z-20 flex h-14 items-center gap-3 border-x-0 border-t-0 px-4 md:px-6">
          <button className="rounded-lg p-2 text-muted hover:bg-elevated lg:hidden" onClick={() => setSidebar(true)} aria-label="Otevřít menu">
            <Menu className="size-5" />
          </button>
          <div className="flex items-center gap-2 text-sm">
            <span className="hidden text-subtle sm:inline">Creator Studio</span>
            <span className="hidden text-subtle sm:inline">/</span>
            <span className="font-medium">{current?.label ?? "Dashboard"}</span>
          </div>
          <button
            onClick={() => setCommand(true)}
            className="ml-auto hidden h-9 w-72 items-center gap-2 rounded-xl border border-border bg-elevated/60 px-3 text-sm text-subtle transition-colors hover:border-brand/40 md:flex"
          >
            <Search className="size-4" /> Hledat nebo spustit akci…
            <kbd className="ml-auto rounded-md border border-border px-1.5 text-[10px]">Ctrl K</kbd>
          </button>
          <div className="ml-auto flex items-center gap-1 md:ml-0">
            <Tip content={theme === "dark" ? "Světlý režim" : "Tmavý režim"}>
              <button onClick={toggleTheme} className="rounded-lg p-2 text-muted hover:bg-elevated hover:text-fg" aria-label="Přepnout motiv">
                {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
              </button>
            </Tip>
            <Tip content="API klíče & integrace">
              <button onClick={() => navigate("/settings")} className="rounded-lg p-2 text-muted hover:bg-elevated hover:text-fg" aria-label="API klíče">
                <KeyRound className="size-4" />
              </button>
            </Tip>
            <Tip content={`Odhlásit (${user?.email ?? ""})`}>
              <button
                onClick={async () => {
                  await signOut();
                  toast.success("Byli jste odhlášeni");
                  navigate("/login", { replace: true });
                }}
                className="rounded-lg p-2 text-muted hover:bg-danger/10 hover:text-danger"
                aria-label="Odhlásit"
              >
                <LogOut className="size-4" />
              </button>
            </Tip>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 md:px-8 md:py-8">
          <motion.div key={location.pathname} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }}>
            <Outlet />
          </motion.div>
        </main>
      </div>
      <CommandPalette />
    </div>
  );
}
