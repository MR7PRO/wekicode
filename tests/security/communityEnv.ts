import { evaluateRlsEnv, type RlsTestConfig } from "./rlsEnvGate";

export type CommunityConfig = {
  backend: RlsTestConfig;
  forumId: string;
  tagId: string;
  moderator?: { email: string; password: string };
};

/** Pure validation only: never imports the SDK or opens a connection. */
export function communityConfig(env: Record<string, string | undefined>): CommunityConfig | null {
  const gate = evaluateRlsEnv(env);
  if (gate.status === "reject") throw new Error(`RLS safety gate rejected environment: ${gate.errors.join("; ")}`);
  if (gate.status === "skip") return null;
  let moderator: CommunityConfig["moderator"];
  if (env.RLS_COMMUNITY_MOD_EMAIL || env.RLS_COMMUNITY_MOD_PASSWORD) {
    const modGate = evaluateRlsEnv({ ...env, RLS_USER_B_EMAIL: env.RLS_COMMUNITY_MOD_EMAIL, RLS_USER_B_PASSWORD: env.RLS_COMMUNITY_MOD_PASSWORD });
    if (modGate.status !== "ok" || env.RLS_COMMUNITY_MOD_EMAIL?.toLowerCase() === gate.config.userB.email.toLowerCase())
      throw new Error("RLS safety gate rejected environment: moderator must be a third dedicated test account with valid credentials");
    moderator = modGate.config.userB;
  }
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  for (const name of ["RLS_COMMUNITY_FORUM_ID", "RLS_COMMUNITY_TAG_ID"]) {
    if (env[name] && !uuid.test(env[name] ?? "")) throw new Error(`RLS safety gate rejected environment: invalid ${name}`);
  }
  if (!env.RLS_COMMUNITY_FORUM_ID || !env.RLS_COMMUNITY_TAG_ID) return null;
  return { backend: gate.config, forumId: env.RLS_COMMUNITY_FORUM_ID, tagId: env.RLS_COMMUNITY_TAG_ID, moderator };
}

export function communityUiOrigin(env: Record<string, string | undefined>): string {
  const url = new URL(env.E2E_BASE_URL || "http://localhost:8080");
  if (env.E2E_COMMUNITY_ISOLATED !== "true" || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
    !["http:", "https:"].includes(url.protocol) || url.username || url.password || url.pathname !== "/" || url.search || url.hash)
    throw new Error("RLS safety gate rejected environment: community browser tests require an explicitly isolated loopback UI");
  return url.origin;
}
