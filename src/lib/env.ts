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
  /** SHA-256 of the password — never the password itself. */
  passwordHash: string;
}

/** Normalises a login name: "Jakub", " JAKUB " and "jakub" are the same user. */
export const normalizeLogin = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

// sha256("Heslo123*") — shared default password of the team accounts.
const DEFAULT_TEAM_HASH = "eadcee24062b1922801f4c2b1b437ad2507f0cec8d992c37e1d7118321abfef3";
// sha256("Admin*")
const DEFAULT_ADMIN_HASH = "4a10a5268ac9e6bec4ba1e87d1a147cf82314e357cf6ba82397cb97092749cb1";

/**
 * VITE_DEMO_USERS="jakub:Jakub:<sha256>;karel:Karel:<sha256>" — the hash is optional
 * (falls back to the default team password). Generate hashes with `npm run hash-password`.
 */
function parseDemoUsers(value?: string): DemoUser[] {
  if (!value?.trim()) {
    return [
      { username: "jakub", name: "Jakub", passwordHash: DEFAULT_TEAM_HASH },
      { username: "karel", name: "Karel", passwordHash: DEFAULT_TEAM_HASH },
      { username: "marek", name: "Marek", passwordHash: DEFAULT_TEAM_HASH },
      { username: "admin", name: "Admin", passwordHash: DEFAULT_ADMIN_HASH },
    ];
  }
  return value
    .split(/[;,\n]/)
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [u, n, h] = entry.split(":").map((x) => x.trim());
      return { username: normalizeLogin(u), name: n || u, passwordHash: (h || DEFAULT_TEAM_HASH).toLowerCase() };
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
