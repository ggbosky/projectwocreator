/**
 * Runtime configuration. Everything prefixed with VITE_ is embedded into the
 * client bundle, so NEVER put a secret here (AI keys, service_role key, ...).
 * The Supabase anon key is public by design — data is protected by RLS.
 */
const raw = import.meta.env;

export type AuthMode = "demo" | "supabase";

export interface DemoUser {
  /** Login name, compared without case and diacritics. */
  username: string;
  name: string;
  /** Initial password as PBKDF2-SHA256 (hex salt + hex hash) — never the password itself. */
  salt: string;
  hash: string;
  iterations: number;
}

/** Normalises a login name: "Karel", " KAREL " and "karel" are the same user. */
export const normalizeLogin = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

/**
 * The ONLY accounts allowed in demo mode. Each starts with the team's initial
 * password and must replace it at first sign-in.
 */
const DEFAULT_USERS: DemoUser[] = [
  { username: "karel", name: "Karel", salt: "f7ea4cc9984d8cf9d575c0bb964f7a96", hash: "71e413133bd1c7117f247de5f801c6eea4b2e54e84a89bce955fdc276746b967", iterations: 150_000 },
  { username: "marek", name: "Marek", salt: "08c9afe6e06661481ef68f06fc644b8b", hash: "14f31431f88c76b51cbeb4569daf2104cf5c79edef50c57ad1d12f6ff31e12d5", iterations: 150_000 },
];

/**
 * VITE_DEMO_USERS="karel:Karel:<salt>:<hash>;marek:Marek:<salt>:<hash>"
 * (`npm run hash-password -- "Heslo"` prints `<salt>:<hash>`). Replaces the default list.
 */
function parseDemoUsers(value?: string): DemoUser[] {
  if (!value?.trim()) return DEFAULT_USERS;
  return value
    .split(/[;\n]/)
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [u, n, salt, hash] = entry.split(":").map((x) => x.trim());
      if (!u || !/^[0-9a-f]{32}$/i.test(salt ?? "") || !/^[0-9a-f]{64}$/i.test(hash ?? "")) {
        throw new Error(`VITE_DEMO_USERS: neplatný záznam pro „${u}“ (očekává se login:Jméno:salt:hash)`);
      }
      return { username: normalizeLogin(u), name: n || u, salt: salt.toLowerCase(), hash: hash.toLowerCase(), iterations: 150_000 };
    });
}

const requestedMode = (raw.VITE_AUTH_MODE ?? "demo").toLowerCase() as AuthMode;
const supabaseUrl = raw.VITE_SUPABASE_URL ?? "";
const supabaseAnonKey = raw.VITE_SUPABASE_ANON_KEY ?? "";
const hasSupabase = Boolean(supabaseUrl && supabaseAnonKey);

export const env = {
  authMode: (requestedMode === "supabase" && hasSupabase ? "supabase" : "demo") as AuthMode,
  requestedMode,
  supabaseMisconfigured: requestedMode === "supabase" && !hasSupabase,
  supabaseUrl,
  supabaseAnonKey,
  demo: {
    users: parseDemoUsers(raw.VITE_DEMO_USERS),
    usesDefaultPassword: !raw.VITE_DEMO_USERS,
  },
  crmWebhookUrl: raw.VITE_CRM_WEBHOOK_URL ?? "",
  crmDashboardUrl: raw.VITE_CRM_DASHBOARD_URL ?? "https://ggbosky.github.io/projectwodashboard/",
  isProd: raw.PROD,
};
