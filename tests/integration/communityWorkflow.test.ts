import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { communityConfig } from "../security/communityEnv";
import { createRlsFetch } from "../security/rlsEnvGate";

const config = communityConfig(process.env); // Before the dynamic SDK import.
const run = `community-test-${crypto.randomUUID()}`;

describe.skipIf(!config).sequential("Real community workflow (isolated database)", () => {
  let a: SupabaseClient, b: SupabaseClient, mod: SupabaseClient | undefined;
  let aid = "", bid = "", topicId = "", replyId = "", path = "";
  let aPoints = 0, bPoints = 0;
  let originalPrefs: Record<string, unknown> | undefined;
  const points = async (client: SupabaseClient, id: string) => {
    const r = await client.from("profiles").select("points").eq("user_id", id).single();
    expect(r.error).toBeNull();
    return Number(r.data?.points);
  };
  const requireTopic = () => { if (!topicId) throw new Error("Question prerequisite failed; refusing empty-fixture pass"); };
  beforeAll(async () => {
    if (!config) throw new Error("Isolated fixtures required");
    const { createClient } = await import("@supabase/supabase-js");
    const login = async (credentials: { email: string; password: string }) => {
      const client = createClient(config.backend.url, config.backend.anonKey, {
        global: { fetch: createRlsFetch(config.backend) },
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
      const r = await client.auth.signInWithPassword(credentials);
      if (r.error || !r.data.user) throw new Error("Disposable community account authentication failed");
      return { client, id: r.data.user.id };
    };
    ({ client: a, id: aid } = await login(config.backend.userA));
    ({ client: b, id: bid } = await login(config.backend.userB));
    expect(aid).not.toBe(bid);
    for (const id of [aid, bid]) {
      const r = await a.rpc("is_forum_mod", { _user_id: id });
      expect(r.error).toBeNull(); expect(r.data).toBe(false);
    }
    if (config.moderator) {
      const account = await login(config.moderator); mod = account.client;
      const role = await mod.rpc("is_forum_mod", { _user_id: account.id });
      expect(role.error).toBeNull(); expect(role.data).toBe(true);
    }
    const forum = await a.from("forums").select("slug,is_active").eq("id", config.forumId).single();
    expect(forum.error).toBeNull(); expect(forum.data?.is_active).toBe(true);
    const tag = await a.from("forum_tags").select("id").eq("id", config.tagId).single();
    expect(tag.error).toBeNull(); expect(tag.data?.id).toBe(config.tagId);
    aPoints = await points(a, aid); bPoints = await points(b, bid);
    const prefs = await a.from("profiles").select("onboarding_completed,primary_goal,experience_level,preferred_tracks").eq("user_id", aid).single();
    expect(prefs.error).toBeNull(); originalPrefs = prefs.data ?? undefined;
    path = `/forums/${forum.data?.slug}/`;
  });

  it("A completes onboarding and preferences persist without changing B", async () => {
    const before = await b.from("profiles").select("onboarding_completed,primary_goal").eq("user_id", bid).single();
    expect(before.error).toBeNull();
    const save = await a.from("profiles").update({ onboarding_completed: true, primary_goal: "learn", experience_level: "beginner", preferred_tracks: ["Frontend"] }).eq("user_id", aid);
    expect(save.error).toBeNull();
    const read = await a.from("profiles").select("onboarding_completed,primary_goal,preferred_tracks").eq("user_id", aid).single();
    expect(read.error).toBeNull(); expect(read.data).toEqual({ onboarding_completed: true, primary_goal: "learn", preferred_tracks: ["Frontend"] });
    const attack = await b.from("profiles").update({ primary_goal: "jobs" }).eq("user_id", aid).select("user_id");
    expect(attack.data ?? []).toEqual([]);
    const unchanged = await a.from("profiles").select("primary_goal").eq("user_id", aid).single();
    expect(unchanged.error).toBeNull(); expect(unchanged.data?.primary_goal).toBe("learn");
    const after = await b.from("profiles").select("onboarding_completed,primary_goal").eq("user_id", bid).single();
    expect(after.error).toBeNull(); expect(after.data).toEqual(before.data);
  });

  it("A creates a tagged question; B discovers it; topic reputation is +2", async () => {
    if (!config) throw new Error("Isolated config required");
    const result = await a.from("forum_topics").insert({ author_id: aid, forum_id: config.forumId, type: "question", title: run, content: `${run}: How can I test an isolated workflow?` }).select("id").single();
    expect(result.error).toBeNull(); topicId = result.data?.id ?? ""; requireTopic();
    const tags = await a.from("forum_topic_tags").insert({ topic_id: topicId, tag_id: config.tagId }); expect(tags.error).toBeNull();
    const discovered = await b.from("forum_topics").select("id,type,author_id").eq("forum_id", config.forumId).eq("title", run).single();
    expect(discovered.error).toBeNull(); expect(discovered.data).toEqual({ id: topicId, type: "question", author_id: aid });
    const persistedTags = await b.from("forum_topic_tags").select("tag_id").eq("topic_id", topicId);
    expect(persistedTags.error).toBeNull(); expect(persistedTags.data).toEqual([{ tag_id: config.tagId }]);
    expect(await points(a, aid)).toBe(aPoints + 2);
  });

  it("A bookmarks privately; B cannot read or forge A's bookmark, reply, or vote", async () => {
    requireTopic();
    expect((await a.from("forum_bookmarks").insert({ user_id: aid, topic_id: topicId })).error).toBeNull();
    const own = await a.from("forum_bookmarks").select("topic_id").eq("topic_id", topicId);
    expect(own.error).toBeNull(); expect(own.data).toEqual([{ topic_id: topicId }]);
    const hidden = await b.from("forum_bookmarks").select("id").eq("user_id", aid).eq("topic_id", topicId);
    expect(hidden.error).toBeNull(); expect(hidden.data).toEqual([]);
    for (const [table, row] of [
      ["forum_bookmarks", { user_id: aid, topic_id: topicId }],
      ["forum_replies", { author_id: aid, topic_id: topicId, content: run }],
      ["forum_votes", { user_id: aid, topic_id: topicId, value: 1 }],
    ] as const) expect((await b.from(table).insert(row)).error).not.toBeNull();
    const edit = await b.from("forum_topics").update({ title: "unauthorized" }).eq("id", topicId).select("id");
    expect(edit.data ?? []).toEqual([]);
    const read = await a.from("forum_topics").select("title").eq("id", topicId).single();
    expect(read.error).toBeNull(); expect(read.data?.title).toBe(run);
  });

  it("B replies and votes once; server balances change by +3 and +5", async () => {
    requireTopic();
    const r = await b.from("forum_replies").insert({ topic_id: topicId, author_id: bid, content: `${run}: use an isolated fixture and assert persistence.` }).select("id").single();
    expect(r.error).toBeNull(); replyId = r.data?.id ?? ""; expect(replyId).not.toBe("");
    const vote = { user_id: bid, topic_id: topicId, value: 1 };
    expect((await b.from("forum_votes").insert(vote)).error).toBeNull();
    expect((await b.from("forum_votes").insert(vote)).error).not.toBeNull();
    const read = await a.from("forum_topics").select("score,replies_count").eq("id", topicId).single();
    expect(read.error).toBeNull(); expect(read.data).toEqual({ score: 1, replies_count: 1 });
    expect(await points(a, aid)).toBe(aPoints + 7); expect(await points(b, bid)).toBe(bPoints + 3);
  });

  it("only A accepts B's valid reply; solution and +15 reward persist", async () => {
    requireTopic(); if (!replyId) throw new Error("Reply prerequisite failed");
    const denied = await b.rpc("mark_forum_solution", { p_reply_id: replyId });
    expect(denied.error).toBeNull(); expect(denied.data?.success).toBe(false);
    const accepted = await a.rpc("mark_forum_solution", { p_reply_id: replyId });
    expect(accepted.error).toBeNull(); expect(accepted.data?.success).toBe(true);
    const topic = await b.from("forum_topics").select("status,solved_reply_id").eq("id", topicId).single();
    expect(topic.error).toBeNull(); expect(topic.data).toEqual({ status: "solved", solved_reply_id: replyId });
    const reply = await b.from("forum_replies").select("is_solution").eq("id", replyId).single();
    expect(reply.error).toBeNull(); expect(reply.data?.is_solution).toBe(true);
    expect(await points(b, bid)).toBe(bPoints + 18);
  });

  it("B receives only its solution notification and cannot read or mutate A's notifications", async () => {
    requireTopic();
    const mine = await b.from("user_notifications").select("id,user_id,actor_id,type").eq("link", path + topicId);
    expect(mine.error).toBeNull(); expect(mine.data).toHaveLength(1);
    expect(mine.data?.[0]).toMatchObject({ user_id: bid, actor_id: aid, type: "topic_solved" });
    const theirs = await a.from("user_notifications").select("id,user_id,type").eq("link", path + topicId);
    expect(theirs.error).toBeNull(); expect(theirs.data).toHaveLength(1); expect(theirs.data?.[0].type).toBe("reply_to_topic");
    const id = theirs.data?.[0].id; if (!id) throw new Error("Expected reply notification absent");
    const hidden = await b.from("user_notifications").select("id").eq("id", id);
    expect(hidden.error).toBeNull(); expect(hidden.data).toEqual([]);
    const edit = await b.from("user_notifications").update({ is_read: true }).eq("id", id).select("id");
    expect(edit.data ?? []).toEqual([]);
    const read = await a.from("user_notifications").select("is_read").eq("id", id).single();
    expect(read.error).toBeNull(); expect(read.data?.is_read).toBe(false);
    expect((await b.from("user_notifications").insert({ user_id: aid, actor_id: bid, type: "mention", title: run })).error).not.toBeNull();
  });

  it.skipIf(!config?.moderator)("moderator reviews a report and locks the topic; B cannot moderate or reply afterwards", async () => {
    requireTopic(); if (!mod) throw new Error("Dedicated moderator required");
    expect((await b.from("forum_reports").insert({ topic_id: topicId, reporter_id: bid, reason: "spam", details: run })).error).toBeNull();
    const report = await mod.from("forum_reports").select("id,status").eq("topic_id", topicId).eq("details", run).single();
    expect(report.error).toBeNull(); expect(report.data?.status).toBe("pending");
    const id = report.data?.id; if (!id) throw new Error("Report fixture absent");
    const attack = await b.from("forum_topics").update({ is_locked: true }).eq("id", topicId).select("id");
    expect(attack.data ?? []).toEqual([]);
    const { data: { user } } = await mod.auth.getUser(); if (!user) throw new Error("Moderator session absent");
    const denied = await b.from("forum_reports").update({ status: "accepted", reviewed_by: bid }).eq("id", id).select("id");
    expect(denied.data ?? []).toEqual([]);
    expect((await mod.from("forum_reports").update({ status: "accepted", reviewed_by: user.id, reviewed_at: new Date().toISOString() }).eq("id", id)).error).toBeNull();
    expect((await mod.from("forum_topics").update({ is_locked: true }).eq("id", topicId)).error).toBeNull();
    const read = await mod.from("forum_reports").select("status,reviewed_by").eq("id", id).single();
    expect(read.error).toBeNull(); expect(read.data).toEqual({ status: "accepted", reviewed_by: user.id });
    const lock = await a.from("forum_topics").select("is_locked").eq("id", topicId).single();
    expect(lock.error).toBeNull(); expect(lock.data?.is_locked).toBe(true);
    expect((await b.from("forum_replies").insert({ topic_id: topicId, author_id: bid, content: run })).error).not.toBeNull();
  });

  afterAll(async () => {
    // Exact run-owned topic only. Cascades remove its replies/tags/votes/bookmark/report.
    if (topicId && a) {
      if (mod) expect((await mod.from("forum_topics").update({ is_locked: false }).eq("id", topicId).eq("title", run)).error).toBeNull();
      const deleted = await (mod ?? a).from("forum_topics").delete().eq("id", topicId).eq("author_id", aid).eq("title", run).select("id");
      expect(deleted.error).toBeNull(); expect(deleted.data).toEqual([{ id: topicId }]);
      for (const client of [a, b]) expect((await client.from("user_notifications").delete().eq("link", path + topicId)).error).toBeNull();
    }
    if (a && originalPrefs) expect((await a.from("profiles").update(originalPrefs).eq("user_id", aid)).error).toBeNull();
    for (const client of [a, b, mod]) if (client) await client.auth.signOut({ scope: "local" });
    // Never reset balances: disposable accounts retain earned points, discard the draft after testing.
  });
});
