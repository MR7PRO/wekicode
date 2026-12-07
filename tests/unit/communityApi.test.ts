import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTopic, createReply, markSolution, toggleBookmark, castVote, createReport, moderateTopic, updateReport } from "@/lib/forum/api";

const mock = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn(), calls: [] as Array<[string, ...unknown[]]>, results: [] as Array<{ data: unknown; error: unknown }> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: mock.from, rpc: mock.rpc } }));
beforeEach(() => {
  vi.clearAllMocks(); mock.calls = []; mock.results = [];
  mock.from.mockImplementation((table: string) => {
    mock.calls.push(["from", table]);
    const response = mock.results.shift() ?? { data: null, error: null };
    const chain: Record<string, unknown> = {};
    for (const method of ["insert", "select", "single", "maybeSingle", "eq", "update", "delete"])
      chain[method] = (...args: unknown[]) => { mock.calls.push([method, ...args]); return chain; };
    chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(response).then(resolve);
    return chain;
  });
});

describe("Existing forum API workflow integration (mocked transport)", () => {
  it("creates a question then links selected tags to the returned topic ID", async () => {
    mock.results.push({ data: { id: "test-topic" }, error: null });
    await createTopic({ userId: "test-a", forumId: "test-forum", title: "Isolated question", content: "Details", type: "question", tagIds: ["test-tag"] });
    expect(mock.calls).toContainEqual(["insert", { forum_id: "test-forum", author_id: "test-a", title: "Isolated question", content: "Details", excerpt: "Details", type: "question" }]);
    expect(mock.calls).toContainEqual(["insert", [{ topic_id: "test-topic", tag_id: "test-tag" }]]);
    expect(mock.rpc).not.toHaveBeenCalled(); // Client must never award reputation.
  });
  it("does not link tags after rejected question creation", async () => {
    mock.results.push({ data: null, error: new Error("RLS denied") });
    await expect(createTopic({ userId: "test-a", forumId: "test-forum", title: "Q", content: "D", type: "question", tagIds: ["test-tag"] })).rejects.toThrow("RLS denied");
    expect(mock.from).toHaveBeenCalledTimes(1);
  });
  it("posts B's reply without any client-side points call", async () => {
    mock.results.push({ data: { id: "test-reply" }, error: null });
    await createReply({ topicId: "test-topic", userId: "test-b", content: "Valid reply" });
    expect(mock.calls).toContainEqual(["insert", { topic_id: "test-topic", author_id: "test-b", content: "Valid reply" }]);
    expect(mock.rpc).not.toHaveBeenCalled();
  });
  it("uses the authorized server RPC for acceptance and propagates rejection", async () => {
    mock.rpc.mockResolvedValue({ data: null, error: new Error("forbidden") });
    await expect(markSolution("test-reply")).rejects.toThrow("forbidden");
    expect(mock.rpc).toHaveBeenCalledExactlyOnceWith("mark_forum_solution", { p_reply_id: "test-reply" });
  });
  it("bookmark add/remove scopes the lookup to the current user and topic", async () => {
    mock.results.push({ data: null, error: null }, { data: null, error: null });
    expect(await toggleBookmark("test-a", "test-topic")).toBe(true);
    expect(mock.calls).toContainEqual(["eq", "user_id", "test-a"]); expect(mock.calls).toContainEqual(["eq", "topic_id", "test-topic"]);
    expect(mock.calls).toContainEqual(["insert", { user_id: "test-a", topic_id: "test-topic" }]);
    mock.results.push({ data: { id: "test-bookmark" }, error: null });
    expect(await toggleBookmark("test-a", "test-topic")).toBe(false);
    expect(mock.calls).toContainEqual(["eq", "id", "test-bookmark"]);
  });
  it("a repeated same-direction vote removes the owned vote rather than inserting again", async () => {
    mock.results.push({ data: { id: "test-vote", value: 1 }, error: null });
    await castVote({ userId: "test-b", topicId: "test-topic", value: 1 });
    expect(mock.calls).toContainEqual(["eq", "user_id", "test-b"]); expect(mock.calls).toContainEqual(["eq", "id", "test-vote"]);
    expect(mock.calls.some(call => call[0] === "insert")).toBe(false); expect(mock.rpc).not.toHaveBeenCalled();
  });
  it("reports start pending with the reporter's identity", async () => {
    await createReport({ reporterId: "test-b", topicId: "test-topic", reason: "spam", details: "test-report" });
    expect(mock.calls).toContainEqual(["insert", { reporter_id: "test-b", topic_id: "test-topic", reply_id: null, reason: "spam", details: "test-report", status: "pending" }]);
  });
  it("moderation propagates server denial; report review records the reviewing identity", async () => {
    mock.results.push({ data: null, error: new Error("denied") });
    await expect(moderateTopic("test-topic", { is_locked: true })).rejects.toThrow("denied");
    await updateReport("test-report", { status: "accepted", reviewedBy: "test-mod" });
    expect(mock.calls).toContainEqual(["update", expect.objectContaining({ status: "accepted", reviewed_by: "test-mod", reviewed_at: expect.any(String) })]);
    expect(mock.calls).toContainEqual(["eq", "id", "test-report"]);
  });
});
