import { create } from "zustand";
import { env, normalizeLogin, type DemoUser } from "@/lib/env";
import { assertNotLocked, clearFailures, credentialFingerprint, logLogin, registerFailure, storePassword, validateNewPassword, verifyAccount } from "@/lib/passwords";
import { safeStorage } from "@/lib/storage";
import { getSupabase } from "@/lib/supabase";
import type { AppUser, TeamRole } from "@/lib/types";
import { sha256Hex, sleep } from "@/lib/utils";

type Status = "loading" | "authenticated" | "unauthenticated";

interface AuthState {
  status: Status;
  user: AppUser | null;
  /** True after a Supabase password-recovery link was opened. */
  recovery: boolean;
  /** Why the user was signed out automatically (shown on the login screen). */
  notice: string | null;
  init: () => Promise<void>;
  signIn: (login: string, password: string) => Promise<void>;
  signOut: (notice?: string) => Promise<void>;
  /** Records activity; also re-checks the session (idle timeout, revoked password). */
  touch: (activity?: boolean) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  updatePassword: (password: string) => Promise<void>;
  /** Verify the current password and store a new one. */
  changePassword: (current: string, next: string) => Promise<"shared" | "browser" | "supabase">;
}

const DEMO_SESSION_KEY = "pw-demo-session";
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // absolute lifetime
export const IDLE_LIMIT_MS = 30 * 60 * 1000; // sign out after 30 min without activity

interface DemoSession {
  email: string;
  name: string;
  sid: string;
  exp: number;
  last: number;
  initial: boolean;
  sig: string;
}

const accountOf = (username: string): DemoUser | undefined => env.demo.users.find((x) => x.username === username);

/** Signature binds the session to the account's CURRENT credential: changing the
 * password (on any device, via the shared store) invalidates all other sessions. */
async function signDemo(account: DemoUser, sid: string, exp: number) {
  return sha256Hex(`${account.username}|${sid}|${exp}|${await credentialFingerprint(account)}`);
}

async function newSession(account: DemoUser, initial: boolean) {
  const sid = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  const exp = Date.now() + SESSION_TTL_MS;
  const sess: DemoSession = { email: account.username, name: account.name, sid, exp, last: Date.now(), initial, sig: await signDemo(account, sid, exp) };
  safeStorage.set(DEMO_SESSION_KEY, JSON.stringify(sess));
  return sess;
}

const demoUser = (s: DemoSession): AppUser => ({ id: `demo-${s.email}`, email: s.email, fullName: s.name, role: "admin", mode: "demo", mustChangePassword: s.initial });

/** Returns the session, or a reason why it is no longer valid. */
async function readDemoSession(): Promise<{ sess: DemoSession | null; reason?: string }> {
  try {
    const raw = safeStorage.get(DEMO_SESSION_KEY);
    if (!raw) return { sess: null };
    const sess = JSON.parse(raw) as DemoSession;
    const account = accountOf(sess.email);
    if (!account || !sess.sid) return { sess: null, reason: "Účet už nemá přístup." };
    if (sess.exp < Date.now()) return { sess: null, reason: "Přihlášení vypršelo, přihlaste se znovu." };
    if (Date.now() - (sess.last ?? 0) > IDLE_LIMIT_MS) return { sess: null, reason: "Byli jste odhlášeni po 30 minutách nečinnosti." };
    if (sess.sig !== (await signDemo(account, sess.sid, sess.exp))) return { sess: null, reason: "Heslo účtu bylo změněno, přihlaste se znovu." };
    return { sess };
  } catch {
    return { sess: null };
  }
}

async function loadSupabaseProfile(userId: string, email: string): Promise<AppUser> {
  const sb = getSupabase()!;
  const { data, error } = await sb.from("profiles").select("id, email, full_name, role").eq("id", userId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) {
    // Authenticated in Supabase Auth but not a team member → no access.
    await sb.auth.signOut();
    throw new Error("Tento účet nemá přístup do Creator Studia. Kontaktujte administrátora.");
  }
  return {
    id: data.id as string,
    email: (data.email as string) ?? email,
    fullName: (data.full_name as string) || email.split("@")[0],
    role: data.role as TeamRole,
    mode: "supabase",
  };
}

let authListenerBound = false;

export const useAuth = create<AuthState>((set, get) => ({
  status: "loading",
  user: null,
  recovery: false,
  notice: null,

  init: async () => {
    if (env.authMode === "demo") {
      const { sess, reason } = await readDemoSession();
      if (!sess) safeStorage.remove(DEMO_SESSION_KEY);
      set(sess ? { status: "authenticated", user: demoUser(sess) } : { status: "unauthenticated", user: null, notice: reason ?? null });
      return;
    }

    const sb = getSupabase()!;
    if (!authListenerBound) {
      authListenerBound = true;
      sb.auth.onAuthStateChange((event, session) => {
        if (event === "PASSWORD_RECOVERY") set({ recovery: true });
        if (event === "SIGNED_OUT" || !session) {
          set({ status: "unauthenticated", user: null });
          return;
        }
        if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
          // Defer DB calls outside the auth callback (supabase-js recommendation).
          setTimeout(async () => {
            try {
              const user = await loadSupabaseProfile(session.user.id, session.user.email ?? "");
              set({ status: "authenticated", user });
            } catch {
              set({ status: "unauthenticated", user: null });
            }
          }, 0);
        }
      });
    }
    const { data } = await sb.auth.getSession();
    if (!data.session) {
      set({ status: "unauthenticated", user: null });
      return;
    }
    try {
      const user = await loadSupabaseProfile(data.session.user.id, data.session.user.email ?? "");
      set({ status: "authenticated", user });
    } catch {
      set({ status: "unauthenticated", user: null });
    }
  },

  signIn: async (loginRaw, password) => {
    if (env.authMode === "demo") {
      const login = normalizeLogin(loginRaw);
      const account = accountOf(login);
      const started = Date.now();
      if (account) await assertNotLocked(account.username);
      // Unknown names still pay the full PBKDF2 cost: no timing hint which accounts exist.
      const result = account ? await verifyAccount(account, password) : await verifyAccount(env.demo.users[0], `${password}\u0000x`).then(() => ({ ok: false, initial: false }));
      await sleep(Math.max(0, 700 - (Date.now() - started)));
      if (!result.ok) {
        if (account) {
          await registerFailure(account.username);
          await logLogin(account.username, false, "špatné heslo");
        } else await logLogin(login.slice(0, 40) || "?", false, "neznámý účet");
        throw new Error("Nesprávné jméno nebo heslo.");
      }
      await clearFailures(account!.username);
      await logLogin(account!.username, true, result.initial ? "výchozí heslo" : undefined);
      const sess = await newSession(account!, result.initial);
      set({ status: "authenticated", user: demoUser(sess), notice: null });
      return;
    }
    const email = loginRaw.trim().toLowerCase();
    const sb = getSupabase()!;
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error || !data.user) {
      throw new Error(error?.message === "Invalid login credentials" ? "Nesprávný e-mail nebo heslo." : error?.message ?? "Přihlášení selhalo.");
    }
    const user = await loadSupabaseProfile(data.user.id, data.user.email ?? email);
    set({ status: "authenticated", user, notice: null });
  },

  signOut: async (notice) => {
    if (env.authMode === "demo") {
      safeStorage.remove(DEMO_SESSION_KEY);
    } else {
      await getSupabase()!.auth.signOut();
    }
    set({ status: "unauthenticated", user: null, recovery: false, notice: notice ?? null });
  },

  touch: async (activity = true) => {
    if (env.authMode !== "demo" || get().status !== "authenticated") return;
    const { sess, reason } = await readDemoSession();
    if (!sess) {
      await get().signOut(reason ?? "Přihlášení vypršelo.");
      return;
    }
    if (!activity) return;
    sess.last = Date.now();
    safeStorage.set(DEMO_SESSION_KEY, JSON.stringify(sess));
  },

  requestPasswordReset: async (email) => {
    if (env.authMode === "demo") {
      await sleep(600);
      throw new Error("Zapomenuté heslo obnoví správce aplikace. Napište mu a nastaví vám nové výchozí heslo.");
    }
    const redirectTo = `${window.location.origin}${import.meta.env.BASE_URL}reset-password`;
    const { error } = await getSupabase()!.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo });
    if (error) throw new Error(error.message);
  },

  changePassword: async (current, next) => {
    const user = get().user;
    if (!user) throw new Error("Nejste přihlášeni.");
    if (env.authMode !== "demo") {
      await get().updatePassword(next);
      return "supabase";
    }
    const account = accountOf(user.email);
    if (!account) throw new Error("Účet nebyl nalezen.");
    const problem = validateNewPassword(next, account.username);
    if (problem) throw new Error(problem);
    await assertNotLocked(account.username);
    const check = await verifyAccount(account, current);
    if (!check.ok) {
      await registerFailure(account.username);
      throw new Error("Současné heslo nesouhlasí.");
    }
    if (current === next) throw new Error("Nové heslo musí být jiné než současné.");
    const where = await storePassword(account.username, next);
    await logLogin(account.username, true, "změna hesla");
    // New session signed with the new credential — every other session becomes invalid.
    const sess = await newSession(account, false);
    set({ user: demoUser(sess) });
    return where;
  },

  updatePassword: async (password) => {
    if (password.length < 10) throw new Error("Heslo musí mít alespoň 10 znaků.");
    if (env.authMode === "demo") throw new Error("V demo režimu nelze heslo měnit z aplikace.");
    const { error } = await getSupabase()!.auth.updateUser({ password });
    if (error) throw new Error(error.message);
    set({ recovery: false });
    void get().init();
  },
}));
