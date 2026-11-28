// Node's web APIs keep VM responses independent of jsdom. All clients and fetches are mocked.
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";

type Handler = (request: Request) => Promise<Response>;
type Endpoint = "ai-chat" | "ai-forum";

function loadHandler(endpoint: Endpoint, options: {
  signedIn?: boolean;
  limitError?: boolean;
  limited?: boolean;
} = {}) {
  let handler: Handler | undefined;
  const rpc = vi.fn().mockResolvedValue({
    data: endpoint === "ai-forum" ? (options.limited ? 10 : 0) : {
      allowed: !options.limited, remaining: 19, retry_after: 120,
    },
    error: options.limitError ? { message: "offline mock failure" } : null,
  });
  const insert = vi.fn().mockResolvedValue({ error: null });
  const authClient = { auth: { getUser: vi.fn().mockResolvedValue({
    data: { user: options.signedIn === false ? null : { id: "test-user-id" } },
    error: null,
  }) } };
  const adminClient = { rpc, from: vi.fn(() => ({ insert })) };
  const createClient = vi.fn((_url: string, key: string) =>
    key === "mock-public-key" ? authClient : adminClient);
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
    choices: [{ message: { content: '{"improvedTitle":"Mock title"}' } }],
  }), { status: 200 }));
  const source = readFileSync(`supabase/functions/${endpoint}/index.ts`, "utf8");
  const javascript = ts.transpileModule(source.replace(/^import .*;\r?\n/gm, ""), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
  }).outputText;
  runInNewContext(javascript, {
    serve: (callback: Handler) => { handler = callback; },
    createClient, fetch, Response, TextEncoder,
    console: { log: vi.fn(), error: vi.fn() },
    Deno: { env: { get: (name: string) => ({
      SUPABASE_URL: "https://mock.invalid",
      SUPABASE_ANON_KEY: "mock-public-key",
      SUPABASE_SERVICE_ROLE_KEY: "mock-system-key",
      LOVABLE_API_KEY: "mock-ai-key",
    }[name]) } },
  });
  if (!handler) throw new Error("Handler was not registered");
  return { handler, rpc, fetch, createClient };
}

function request(endpoint: Endpoint, authorized = true) {
  return new Request("https://mock.invalid", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(authorized ? { Authorization: "Bearer mock-session" } : {}),
    },
    body: JSON.stringify(endpoint === "ai-forum"
      ? { action: "suggest_topic", title: "Mock question" }
      : { messages: [{ role: "user", content: "Mock question" }] }),
  });
}

describe.each<Endpoint>(["ai-chat", "ai-forum"])("%s authorization (offline)", (endpoint) => {
  it("rejects missing authentication before any client or AI request", async () => {
    const mock = loadHandler(endpoint);
    expect((await mock.handler(request(endpoint, false))).status).toBe(401);
    expect(mock.createClient).not.toHaveBeenCalled();
    expect(mock.fetch).not.toHaveBeenCalled();
  });

  it("rejects an invalid session before checking limits or calling AI", async () => {
    const mock = loadHandler(endpoint, { signedIn: false });
    expect((await mock.handler(request(endpoint))).status).toBe(401);
    expect(mock.rpc).not.toHaveBeenCalled();
    expect(mock.fetch).not.toHaveBeenCalled();
  });

  it("fails closed with 503 when the usage-limit check fails", async () => {
    const mock = loadHandler(endpoint, { limitError: true });
    expect((await mock.handler(request(endpoint))).status).toBe(503);
    expect(mock.rpc).toHaveBeenCalledTimes(1);
    expect(mock.fetch).not.toHaveBeenCalled();
  });

  it("blocks an exhausted limit without calling AI", async () => {
    const mock = loadHandler(endpoint, { limited: true });
    expect((await mock.handler(request(endpoint))).status).toBe(429);
    expect(mock.fetch).not.toHaveBeenCalled();
  });

  it("preserves successful authenticated requests using server-side limit checks", async () => {
    const mock = loadHandler(endpoint);
    expect((await mock.handler(request(endpoint))).status).toBe(200);
    expect(mock.rpc).toHaveBeenCalledWith(
      endpoint === "ai-forum" ? "ai_usage_count_today" : "check_ai_chat_rate_limit",
      endpoint === "ai-forum"
        ? { _user_id: "test-user-id", _action: "suggest_topic" }
        : { p_user_id: "test-user-id", p_max_requests: 20, p_window_minutes: 60 },
    );
    expect(mock.createClient.mock.calls[1]?.[1]).toBe("mock-system-key");
    expect(mock.fetch).toHaveBeenCalledTimes(1);
  });
});