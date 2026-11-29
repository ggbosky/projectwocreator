/**
 * Demo-mode account security (Karel and Marek only).
 *
 *  - Initial passwords and changed passwords are PBKDF2-SHA256 with a per-account salt.
 *  - A changed password is stored in the claude.ai artifact's shared database (`db`
 *    capability), so it is valid on every device; without that database (static hosting)
 *    it falls back to this browser.
 *  - Failed sign-ins are counted per account in the shared database: 5 failures lock the
 *    account for 15 minutes (escalating), so guessing from several devices does not help.
 *  - Every sign-in attempt is recorded (account, time, success, the claude.ai viewer).
 *
 * This is a gate for a two-person team on top of claude.ai sharing — the strongest
 * control is still who the artifact is shared with. Supabase mode is the server-grade option.
 */
import type { DemoUser } from "./env";
import { safeStorage } from "./storage";

interface DbDoc {
  get(): Promise<{ exists: boolean; data(): Record<string, unknown> | undefined }>;
  set(data: Record<string, unknown>): Promise<void>;
  delete(): Promise<void>;
}
interface DbQuery {
  orderBy(field: string, dir?: "asc" | "desc"): DbQuery;
  limit(n: number): DbQuery;
  get(): Promise<{ docs: { id: string; data(): Record<string, unknown> | undefined }[] }>;
}
interface DbNs {
  doc(path: string): DbDoc;
  collection(path: string): DbQuery & { add(data: Record<string, unknown>): Promise<unknown> };
}
interface UserNs {
  id(): Promise<string | null>;
}

export interface StoredPassword {
  salt: string;
  hash: string;
  iterations: number;
  updatedAt: string;
}

export interface LoginEvent {
  username: string;
  ok: boolean;
  at: string;
  reason?: string;
  viewer?: string | null;
  device?: string;
}

const LOCAL_PW = (u: string) => `pw-pass-${u}`;
const LOCAL_LOCK = (u: string) => `pw-lock-${u}`;
const LOCAL_LOG = "pw-login-log";
const ITERATIONS = 150_000;
const MAX_FAILS = 5;

/* ------------------------------ capabilities ------------------------------ */

const w = () => window as unknown as { claude?: { use(n: string): Promise<unknown> } };
const capPromises = new Map<string, Promise<unknown>>();
function cap<T>(name: string): Promise<T | null> {
  if (!capPromises.has(name)) {
    const c = w().claude;
    capPromises.set(name, c?.use ? Promise.race([c.use(name).catch(() => null), new Promise((r) => setTimeout(() => r(null), 8000))]) : Promise.resolve(null));
  }
  return capPromises.get(name) as Promise<T | null>;
}
const db = () => cap<DbNs>("db");
const viewerId = async () => {
  const u = await cap<UserNs>("user");
  try {
    return u ? await u.id() : null;
  } catch {
    return null;
  }
};

/* --------------------------------- crypto --------------------------------- */

const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");
const unhex = (s: string) => new Uint8Array(s.match(/../g)!.map((h) => parseInt(h, 16)));

async function pbkdf2(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256));
}

/** Constant-time string compare (equal-length hex). */
function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/* -------------------------------- passwords ------------------------------- */

export async function passwordStorage(): Promise<"shared" | "browser"> {
  return (await db()) ? "shared" : "browser";
}

export async function getStoredPassword(username: string): Promise<StoredPassword | null> {
  const d = await db();
  if (d) {
    try {
      const snap = await d.doc(`accounts/${username}`).get();
      const v = snap.exists ? (snap.data() as Partial<StoredPassword>) : undefined;
      return v?.salt && v.hash ? (v as StoredPassword) : null;
    } catch {
      /* fall through to the browser copy */
    }
  }
  try {
    const raw = safeStorage.get(LOCAL_PW(username));
    return raw ? (JSON.parse(raw) as StoredPassword) : null;
  } catch {
    return null;
  }
}

/** Fingerprint of the current credential (session signatures depend on it). */
export async function credentialFingerprint(account: DemoUser): Promise<string> {
  const stored = await getStoredPassword(account.username);
  return stored ? stored.hash : account.hash;
}

export async function verifyAccount(account: DemoUser, password: string): Promise<{ ok: boolean; initial: boolean }> {
  const stored = await getStoredPassword(account.username);
  if (stored) return { ok: same(await pbkdf2(password, unhex(stored.salt), stored.iterations || ITERATIONS), stored.hash), initial: false };
  return { ok: same(await pbkdf2(password, unhex(account.salt), account.iterations), account.hash), initial: true };
}

const WEAK = ["heslo123", "heslo1234", "password", "12345678", "qwerty", "projectwo", "admin"];

export function validateNewPassword(pw: string, username?: string): string | null {
  if (pw.length < 10) return "Heslo musí mít aspoň 10 znaků.";
  if (!/[a-zá-ž]/i.test(pw) || !/\d/.test(pw)) return "Heslo musí obsahovat písmena i číslici.";
  const low = pw.toLowerCase();
  if (WEAK.some((x) => low.includes(x))) return "Heslo je příliš snadno uhodnutelné.";
  if (username && low.includes(username.toLowerCase())) return "Heslo nesmí obsahovat přihlašovací jméno.";
  return null;
}

export async function storePassword(username: string, password: string): Promise<"shared" | "browser"> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const rec: StoredPassword = { salt: hex(salt.buffer), hash: await pbkdf2(password, salt, ITERATIONS), iterations: ITERATIONS, updatedAt: new Date().toISOString() };
  const d = await db();
  if (d) {
    try {
      await d.doc(`accounts/${username}`).set({ ...rec });
      safeStorage.remove(LOCAL_PW(username));
      return "shared";
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === "permission_denied" || code === "invalid_argument" || code === "not_granted") {
        throw new Error("Nemáte oprávnění ukládat do sdílených dat aplikace. Požádejte vlastníka, ať vám ji nasdílí s právem upravovat.");
      }
      throw new Error("Heslo se nepodařilo uložit, zkuste to znovu.");
    }
  }
  safeStorage.set(LOCAL_PW(username), JSON.stringify(rec));
  return "browser";
}

/* --------------------------------- lockout -------------------------------- */

interface LockState {
  fails: number;
  lockedUntil: number;
  lockouts: number;
}

async function readLock(username: string): Promise<LockState> {
  const d = await db();
  if (d) {
    try {
      const s = await d.doc(`security/${username}`).get();
      if (s.exists) return { fails: 0, lockedUntil: 0, lockouts: 0, ...(s.data() as Partial<LockState>) };
    } catch {
      /* fall back */
    }
  }
  try {
    return { fails: 0, lockedUntil: 0, lockouts: 0, ...JSON.parse(safeStorage.get(LOCAL_LOCK(username)) ?? "{}") };
  } catch {
    return { fails: 0, lockedUntil: 0, lockouts: 0 };
  }
}

async function writeLock(username: string, s: LockState) {
  safeStorage.set(LOCAL_LOCK(username), JSON.stringify(s));
  const d = await db();
  if (d) await d.doc(`security/${username}`).set({ ...s }).catch(() => undefined);
}

/** Throws when the account is locked. */
export async function assertNotLocked(username: string) {
  const s = await readLock(username);
  if (s.lockedUntil > Date.now()) {
    const min = Math.ceil((s.lockedUntil - Date.now()) / 60000);
    throw new Error(`Účet je kvůli opakovaným chybným pokusům dočasně zamčený. Zkuste to za ${min} min.`);
  }
}

export async function registerFailure(username: string) {
  const s = await readLock(username);
  const fails = s.fails + 1;
  if (fails >= MAX_FAILS) {
    const lockouts = s.lockouts + 1;
    // 15 min, then 30, 60 … max 24 h
    const minutes = Math.min(24 * 60, 15 * 2 ** (lockouts - 1));
    await writeLock(username, { fails: 0, lockouts, lockedUntil: Date.now() + minutes * 60_000 });
  } else await writeLock(username, { ...s, fails });
}

export async function clearFailures(username: string) {
  await writeLock(username, { fails: 0, lockedUntil: 0, lockouts: 0 });
}

/* -------------------------------- login log ------------------------------- */

function device() {
  const ua = navigator.userAgent;
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "?";
  const br = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : /Firefox\//.test(ua) ? "Firefox" : "?";
  return `${br} · ${os}`;
}

export async function logLogin(username: string, ok: boolean, reason?: string) {
  const ev: LoginEvent = { username, ok, at: new Date().toISOString(), reason, viewer: await viewerId(), device: device() };
  try {
    const list = JSON.parse(safeStorage.get(LOCAL_LOG) ?? "[]") as LoginEvent[];
    safeStorage.set(LOCAL_LOG, JSON.stringify([ev, ...list].slice(0, 50)));
  } catch {
    /* ignore */
  }
  const d = await db();
  if (d) await d.collection("logins").add({ ...ev }).catch(() => undefined);
}

export async function recentLogins(limit = 30): Promise<{ events: LoginEvent[]; shared: boolean }> {
  const d = await db();
  if (d) {
    try {
      const snap = await d.collection("logins").orderBy("at", "desc").limit(limit).get();
      return { events: snap.docs.map((x) => x.data() as unknown as LoginEvent), shared: true };
    } catch {
      /* fall back */
    }
  }
  try {
    return { events: (JSON.parse(safeStorage.get(LOCAL_LOG) ?? "[]") as LoginEvent[]).slice(0, limit), shared: false };
  } catch {
    return { events: [], shared: false };
  }
}
