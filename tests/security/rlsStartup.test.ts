import { afterEach, describe, expect, it, vi } from "vitest";

const sdkLoaded = vi.hoisted(() => vi.fn());
vi.mock("@supabase/supabase-js", () => {
  sdkLoaded();
  throw new Error("Database SDK must not load in rejected environments");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  sdkLoaded.mockClear();
});

describe("RLS startup safety", () => {
  const unsafeEnvironments = [
    { RLS_TEST_ENV: "staging", RLS_TEST_URL: "https://epajjiiuaqjieecvmpln.supabase.co" },
    { RLS_TEST_ENV: "staging", RLS_TEST_URL: "https://weki7code.netlify.app" },
    { RLS_TEST_ENV: "staging" },
  ];

  it.each(unsafeEnvironments)("rejects unsafe configuration before loading the database SDK (%#)", async (env) => {
    vi.resetModules();
    vi.stubEnv("RLS_TEST_ENV", env.RLS_TEST_ENV);
    vi.stubEnv("RLS_TEST_URL", env.RLS_TEST_URL);
    await expect(import("./rls.test")).rejects.toThrow("RLS safety gate rejected environment");
    expect(sdkLoaded).not.toHaveBeenCalled();
  });

  it.each(unsafeEnvironments)("rejects unsafe order-test configuration before loading the database SDK (%#)", async (env) => {
    vi.resetModules();
    vi.stubEnv("RLS_TEST_ENV", env.RLS_TEST_ENV);
    vi.stubEnv("RLS_TEST_URL", env.RLS_TEST_URL);
    await expect(import("./orderCompletion.test")).rejects.toThrow("RLS safety gate rejected environment");
    expect(sdkLoaded).not.toHaveBeenCalled();
  });

  it.each(unsafeEnvironments)("rejects unsafe points-test configuration before loading the database SDK (%#)", async (env) => {
    vi.resetModules();
    vi.stubEnv("RLS_TEST_ENV", env.RLS_TEST_ENV);
    vi.stubEnv("RLS_TEST_URL", env.RLS_TEST_URL);
    await expect(import("./pointsIntegrity.test")).rejects.toThrow("RLS safety gate rejected environment");
    expect(sdkLoaded).not.toHaveBeenCalled();
  });

  for (const module of ["integration", "browser"] as const) {
    it.each([...unsafeEnvironments, { RLS_TEST_ENV: "local", RLS_TEST_URL: "http://127.0.0.1:8001", SUPABASE_SERVICE_ROLE_KEY: "forbidden-test-placeholder" }])(
      `rejects unsafe community ${module} configuration before loading the database SDK (%#)`, async (env) => {
        vi.resetModules();
        vi.stubEnv("RLS_TEST_ENV", env.RLS_TEST_ENV);
        vi.stubEnv("RLS_TEST_URL", env.RLS_TEST_URL);
        if ("SUPABASE_SERVICE_ROLE_KEY" in env) vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", env.SUPABASE_SERVICE_ROLE_KEY);
        const load = module === "integration"
          ? import("../integration/communityWorkflow.test")
          : import("../../e2e/community/workflow.spec");
        await expect(load).rejects.toThrow("RLS safety gate rejected environment");
        expect(sdkLoaded).not.toHaveBeenCalled();
      },
    );
  }
});