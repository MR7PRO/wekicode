import { describe, expect, it } from "vitest";
import { communityConfig, communityUiOrigin } from "./communityEnv";

const local = () => ({
  RLS_TEST_ENV: "local", RLS_TEST_ISOLATED: "true", RLS_TEST_PROJECT_REF: "local",
  RLS_TEST_URL: "http://127.0.0.1:8001", RLS_TEST_ANON_KEY: "sb_publishable_abcdefghijklmnop",
  RLS_USER_A_EMAIL: "community-test-a@example.com", RLS_USER_A_PASSWORD: "offline-test-only-a",
  RLS_USER_B_EMAIL: "community-test-b@example.com", RLS_USER_B_PASSWORD: "offline-test-only-b",
  RLS_COMMUNITY_FORUM_ID: "10000000-0000-4000-8000-000000000001", RLS_COMMUNITY_TAG_ID: "10000000-0000-4000-8000-000000000002",
});

describe("Community fixture and browser safety (offline)", () => {
  it("skips without configured staging instead of using app credentials", () => {
    expect(communityConfig({})).toBeNull();
    expect(communityConfig({ SUPABASE_URL: "https://production.invalid" })).toBeNull();
  });
  it("skips when the isolated forum/tag fixtures are missing", () => {
    expect(communityConfig({ ...local(), RLS_COMMUNITY_TAG_ID: undefined })).toBeNull();
  });
  it("rejects invalid fixture identifiers", () => {
    expect(() => communityConfig({ ...local(), RLS_COMMUNITY_TAG_ID: "not-a-uuid" })).toThrow("invalid RLS_COMMUNITY_TAG_ID");
  });
  it("validates a distinct moderator with the same test-account gate", () => {
    expect(communityConfig({ ...local(), RLS_COMMUNITY_MOD_EMAIL: "community-test-mod@example.com", RLS_COMMUNITY_MOD_PASSWORD: "offline-test-only-mod" })?.moderator?.email).toBe("community-test-mod@example.com");
    for (const email of ["real-person@example.com", local().RLS_USER_A_EMAIL, local().RLS_USER_B_EMAIL]) {
      expect(() => communityConfig({ ...local(), RLS_COMMUNITY_MOD_EMAIL: email, RLS_COMMUNITY_MOD_PASSWORD: "offline-test-only-mod" })).toThrow("RLS safety gate rejected");
    }
  });
  it("rejects partial moderator credentials and a service-role environment", () => {
    expect(() => communityConfig({ ...local(), RLS_COMMUNITY_MOD_EMAIL: "community-test-mod@example.com" })).toThrow("RLS safety gate rejected");
    expect(() => communityConfig({ ...local(), SUPABASE_SERVICE_ROLE_KEY: "forbidden-placeholder" })).toThrow("RLS safety gate rejected");
  });
  it("browser workflows require explicit isolation and a bare loopback origin", () => {
    expect(communityUiOrigin({ E2E_COMMUNITY_ISOLATED: "true" })).toBe("http://localhost:8080");
    for (const url of ["https://wekicode.lovable.app", "https://weki7code.netlify.app", "http://localhost:8080/path", "http://user:password@localhost:8080", "http://localhost:8080?target=production"]) {
      expect(() => communityUiOrigin({ E2E_COMMUNITY_ISOLATED: "true", E2E_BASE_URL: url })).toThrow("RLS safety gate rejected");
    }
    expect(() => communityUiOrigin({})).toThrow("RLS safety gate rejected");
  });
});