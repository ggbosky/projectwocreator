/**
 * Demo-mode password changes.
 *
 * Built-in accounts start with a default password (SHA-256 in env.ts). When a user
 * changes it, a salted PBKDF2-SHA256 hash is stored:
 *  - in the claude.ai artifact's shared database (`db` capability) → works on every
 *    device and for every viewer of the artifact;
 *  - otherwise in this browser's localStorage (plain static hosting) → this device only.
 * This is a convenience gate for a small team, not server-grade auth — use Supabase
 * mode for that (passwords then live in Supabase Auth).
 */
import { safeStorage } from "./storage";

interface DbDoc {
  get(): Promise<{ exists: boolean; data(): Record<string, unknown> | undefined }>;
  set(data: Record<string, unknown>): Promise<void>;
  delete(): Promise<void>;
}
interface DbNs {
  doc(path: string): DbDoc;
}

export interface StoredPassword {
  salt: string;
  hash: string;
  iterations: number;
  updatedAt: string;
}

const LOCAL = (u: string) => `pw-pass-${u}`;
const ITERATIONS = 150_000;

let dbPromise: Promise<DbNs | null> | null = null;
function db(): Promise<DbNs | null> {
  if (!dbPromise) {
    const w = window as unknown as { claude?: { use(n: string): Promise<unknown> } };
    dbPromise = w.claude?.use
      ? Promise.race([w.claude.use("db").catch(() => null) as Promise<DbNs | null>, new Promise<null>((r) => setTimeout(() => r(null), 8000))])
      : Promise.resolve(null);
  }
  return dbPromise;
}

const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");
const unhex = (s: string) => new Uint8Array(s.match(/../g)!.map((h) => parseInt(h, 16)));

async function pbkdf2(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256));
}

/** Where changed passwords are kept in this environment. */
export async function passwordStorage(): Promise<"shared" | "browser"> {
  return (await db()) ? "shared" : "browser";
}

export async function getStoredPassword(username: string): Promise<StoredPassword | null> {
  const d = await db();
  if (d) {
    try {
      const snap = await d.doc(`accounts/${username}`).get();
      const v = snap.exists ? (snap.data() as Partial<StoredPassword>) : undefined;
      if (v?.salt && v.hash) return v as StoredPassword;
      return null;
    } catch {
      /* fall through to the browser copy */
    }
  }
  try {
    const raw = safeStorage.get(LOCAL(username));
    return raw ? (JSON.parse(raw) as StoredPassword) : null;
  } catch {
    return null;
  }
}

export async function verifyStored(stored: StoredPassword, password: string) {
  return (await pbkdf2(password, unhex(stored.salt), stored.iterations || ITERATIONS)) === stored.hash;
}

export function validateNewPassword(pw: string): string | null {
  if (pw.length < 8) return "Heslo musí mít aspoň 8 znaků.";
  if (!/[a-zA-Zá-žÁ-Ž]/.test(pw) || !/\d/.test(pw)) return "Heslo musí obsahovat písmena i číslici.";
  return null;
}

/** Stores a new password. Returns where it was saved. */
export async function storePassword(username: string, password: string): Promise<"shared" | "browser"> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const rec: StoredPassword = { salt: hex(salt.buffer), hash: await pbkdf2(password, salt, ITERATIONS), iterations: ITERATIONS, updatedAt: new Date().toISOString() };
  const d = await db();
  if (d) {
    try {
      await d.doc(`accounts/${username}`).set({ ...rec });
      safeStorage.remove(LOCAL(username));
      return "shared";
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === "permission_denied" || code === "invalid_argument" || code === "not_granted") {
        throw new Error("Nemáte oprávnění ukládat do sdílených dat této aplikace. Požádejte vlastníka, ať vám ji nasdílí s právem upravovat (Contributor/Editor).");
      }
      throw new Error("Heslo se nepodařilo uložit, zkuste to znovu.");
    }
  }
  safeStorage.set(LOCAL(username), JSON.stringify(rec));
  return "browser";
}
