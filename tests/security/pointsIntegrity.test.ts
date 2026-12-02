import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createRlsFetch, evaluateRlsEnv } from "./rlsEnvGate";

// Import the SDK only after isolation validation; never use application credentials.
const gate = evaluateRlsEnv(process.env);
if (gate.status === "reject") throw new Error(`RLS safety gate rejected environment: ${gate.errors.join("; ")}`);
const keys = ["RLS_POINTS_STOCK_REWARD_ID", "RLS_POINTS_SPEND_REWARD_ID", "RLS_POINTS_QUIZ_ID", "RLS_POINTS_CHALLENGE_ID"] as const;
for (const key of keys) {
  const value = process.env[key];
  if (value && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) throw new Error(`Invalid points fixture UUID in ${key}`);
}

describe.skipIf(gate.status !== "ok")("Points integrity (disposable isolated fixtures only)", () => {
  let a: SupabaseClient;
  let b: SupabaseClient;
  let aId: string;
  let bId: string;

  beforeAll(async () => {
    if (gate.status !== "ok") throw new Error("Isolated configuration required");
    const { createClient } = await import("@supabase/supabase-js");
    const signIn = async (email: string, password: string) => {
      const client = createClient(gate.config.url, gate.config.anonKey, {
        global: { fetch: createRlsFetch(gate.config) },
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error || !data.user) throw new Error("Dedicated points test-account sign-in failed");
      return { client, id: data.user.id };
    };
    const first = await signIn(gate.config.userA.email, gate.config.userA.password);
    const second = await signIn(gate.config.userB.email, gate.config.userB.password);
    a = first.client; aId = first.id; b = second.client; bId = second.id;
  });

  const balance = async (client: SupabaseClient, id: string) => {
    const { data, error } = await client.from("profiles").select("points").eq("user_id", id).single();
    expect(error).toBeNull();
    if (!data) throw new Error("Fixture profile missing");
    return data.points as number;
  };
  const redeem = (client: SupabaseClient, id: string, rewardId: string) => client.from("reward_redemptions").insert({
    user_id: id, reward_id: rewardId, points_spent: 20, redemption_code: `test-${crypto.randomUUID()}`, status: "pending",
  });
  const rewardFixture = async (client: SupabaseClient, id: string, stock: number | null) => {
    const { data, error } = await client.from("rewards").select("points_cost,stock,is_active").eq("id", id).single();
    expect(error).toBeNull();
    expect(data).toMatchObject({ points_cost: 20, stock, is_active: true });
  };

  it.skipIf(!process.env.RLS_POINTS_STOCK_REWARD_ID)("two simultaneous requests cannot redeem the last unit twice", async () => {
    const id = process.env.RLS_POINTS_STOCK_REWARD_ID;
    if (!id) throw new Error("Stock fixture required");
    await rewardFixture(a, id, 1);
    expect(await balance(a, aId)).toBe(100);
    const results = await Promise.all([redeem(a, aId, id), redeem(a, aId, id)]);
    expect(results.filter(r => !r.error)).toHaveLength(1);
    expect(await balance(a, aId)).toBe(80);
    const { data, error } = await a.from("rewards").select("stock").eq("id", id).single();
    expect(error).toBeNull();
    expect(data?.stock).toBe(0);
    const redemptions = await a.from("reward_redemptions").select("id").eq("reward_id", id).eq("user_id", aId);
    expect(redemptions.error).toBeNull();
    expect(redemptions.data).toHaveLength(1);
  });

  it.skipIf(!process.env.RLS_POINTS_SPEND_REWARD_ID)("concurrent spending cannot overdraw 30 points with two 20-point purchases", async () => {
    const id = process.env.RLS_POINTS_SPEND_REWARD_ID;
    if (!id) throw new Error("Spending fixture required");
    await rewardFixture(b, id, null);
    expect(await balance(b, bId)).toBe(30);
    const results = await Promise.all([redeem(b, bId, id), redeem(b, bId, id)]);
    expect(results.filter(r => !r.error)).toHaveLength(1);
    expect(await balance(b, bId)).toBe(10);
    const rows = await b.from("reward_redemptions").select("id").eq("reward_id", id).eq("user_id", bId);
    expect(rows.error).toBeNull();
    expect(rows.data).toHaveLength(1);
  });

  it("rejects a future check-in without changing the balance", async () => {
    const before = await balance(a, aId);
    const future = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const { error } = await a.from("daily_checkins").insert({ user_id: aId, checkin_date: future, points_earned: 5 });
    expect(error).not.toBeNull();
    expect(await balance(a, aId)).toBe(before);
  });

  it("awards the three-day badge on the third check-in, not the fourth", async () => {
    const profile = await a.from("profiles").select("current_streak,last_checkin_date,badges").eq("user_id", aId).single();
    expect(profile.error).toBeNull();
    expect(profile.data?.current_streak).toBe(2);
    expect(profile.data?.last_checkin_date).toBe(new Date(Date.now() - 86400000).toISOString().slice(0, 10));
    expect(profile.data?.badges ?? []).not.toContain("streak_3");
    const before = await balance(a, aId);
    const inserted = await a.from("daily_checkins").insert({ user_id: aId, checkin_date: new Date().toISOString().slice(0, 10), points_earned: 5 });
    expect(inserted.error).toBeNull();
    const after = await a.from("profiles").select("current_streak,badges").eq("user_id", aId).single();
    expect(after.error).toBeNull();
    expect(after.data?.current_streak).toBe(3);
    expect(after.data?.badges).toContain("streak_3");
    expect(await balance(a, aId)).toBe(before + 5);
  });

  it("repeated same-day check-ins award five points only once", async () => {
    const before = await balance(b, bId);
    const args = { user_id: bId, checkin_date: new Date().toISOString().slice(0, 10), points_earned: 5 };
    const first = await b.from("daily_checkins").insert(args);
    expect(first.error).toBeNull();
    const second = await b.from("daily_checkins").insert(args);
    expect(second.error?.code).toBe("23505");
    expect(await balance(b, bId)).toBe(before + 5);
  });

  it.skipIf(!process.env.RLS_POINTS_QUIZ_ID)("repeating a one-question quiz awards its 10 points only once", async () => {
    const id = process.env.RLS_POINTS_QUIZ_ID;
    if (!id) throw new Error("Quiz fixture required");
    const questions = await a.from("quiz_questions_public").select("id").eq("quiz_id", id);
    expect(questions.error).toBeNull();
    expect(questions.data).toHaveLength(1);
    const question = questions.data?.[0];
    if (!question) throw new Error("One-question quiz fixture required");
    const before = await balance(a, aId);
    const args = { p_quiz_id: id, p_answers: { [question.id]: 0 } };
    const first = await a.rpc("submit_quiz_attempt", args);
    expect(first.error).toBeNull();
    expect(first.data).toMatchObject({ success: true, points_earned: 10 });
    const second = await a.rpc("submit_quiz_attempt", args);
    expect(second.data).toMatchObject({ success: false });
    expect(await balance(a, aId)).toBe(before + 10);
  });

  it.skipIf(!process.env.RLS_POINTS_CHALLENGE_ID)("concurrent challenge claims award the configured 25 points once", async () => {
    const id = process.env.RLS_POINTS_CHALLENGE_ID;
    if (!id) throw new Error("Challenge fixture required");
    const challenge = await a.from("weekly_challenges").select("reward_points").eq("id", id).single();
    expect(challenge.error).toBeNull();
    expect(challenge.data?.reward_points).toBe(25);
    const refreshed = await a.rpc("refresh_challenge_progress", { p_challenge_id: id });
    expect(refreshed.error).toBeNull();
    expect(refreshed.data).toMatchObject({ success: true, is_completed: true });
    const before = await balance(a, aId);
    const results = await Promise.all([a.rpc("complete_challenge", { p_challenge_id: id }), a.rpc("complete_challenge", { p_challenge_id: id })]);
    expect(results.filter(r => !r.error && (r.data as { success?: boolean } | null)?.success)).toHaveLength(1);
    expect(await balance(a, aId)).toBe(before + 25);
  });
});