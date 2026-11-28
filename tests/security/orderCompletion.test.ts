import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createRlsFetch, evaluateRlsEnv } from "./rlsEnvGate";

// Validate isolation and every additional account before importing the SDK.
const gate = evaluateRlsEnv(process.env);
if (gate.status === "reject") throw new Error(`RLS safety gate rejected environment: ${gate.errors.join("; ")}`);
const adminConfigured = Boolean(process.env.RLS_ORDER_ADMIN_EMAIL || process.env.RLS_ORDER_ADMIN_PASSWORD);
const adminGate = adminConfigured ? evaluateRlsEnv({
  ...process.env,
  RLS_USER_A_EMAIL: process.env.RLS_ORDER_ADMIN_EMAIL,
  RLS_USER_A_PASSWORD: process.env.RLS_ORDER_ADMIN_PASSWORD,
}) : undefined;
if (adminGate?.status === "reject") throw new Error(`RLS admin safety gate rejected environment: ${adminGate.errors.join("; ")}`);
if (adminConfigured && process.env.RLS_ORDER_ADMIN_EMAIL?.toLowerCase() === process.env.RLS_USER_A_EMAIL?.toLowerCase()) {
  throw new Error("Order admin must differ from the non-admin buyer");
}

const fixtureKeys = ["RLS_ORDER_BUYER_SUBMITTED_ID", "RLS_ORDER_SELLER_SUBMITTED_ID", "RLS_ORDER_PENDING_ID", "RLS_ORDER_DISPUTED_ID"] as const;
for (const key of fixtureKeys) {
  const value = process.env[key];
  if (value && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    throw new Error(`Invalid test-order UUID in ${key}`);
  }
}

describe.skipIf(gate.status !== "ok")("Order completion (isolated backend only)", () => {
  let buyer: SupabaseClient;
  let seller: SupabaseClient;
  let admin: SupabaseClient | undefined;

  beforeAll(async () => {
    if (gate.status !== "ok") throw new Error("Isolated config required");
    const { createClient } = await import("@supabase/supabase-js");
    const signIn = async (email: string, password: string) => {
      const client = createClient(gate.config.url, gate.config.anonKey, {
        global: { fetch: createRlsFetch(gate.config) },
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
      const { error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw new Error("Dedicated test-account sign-in failed");
      return client;
    };
    buyer = await signIn(gate.config.userA.email, gate.config.userA.password);
    seller = await signIn(gate.config.userB.email, gate.config.userB.password);
    if (adminGate?.status === "ok") admin = await signIn(adminGate.config.userA.email, adminGate.config.userA.password);
  });

  const fixture = async (key: typeof fixtureKeys[number], status: string) => {
    const id = process.env[key];
    if (!id) throw new Error("Test-order fixture required");
    const { data: buyerAuth } = await buyer.auth.getUser();
    const { data: sellerAuth } = await seller.auth.getUser();
    const { data, error } = await buyer.from("marketplace_orders").select("id,status,buyer_id,seller_id").eq("id", id).single();
    expect(error).toBeNull();
    expect(data).toMatchObject({ status, buyer_id: buyerAuth.user?.id, seller_id: sellerAuth.user?.id });
    return id;
  };
  const readStatus = async (id: string) => {
    const { data, error } = await buyer.from("marketplace_orders").select("status").eq("id", id).single();
    expect(error).toBeNull();
    return data?.status;
  };

  it.skipIf(!process.env.RLS_ORDER_BUYER_SUBMITTED_ID)("buyer confirms a submitted order", async () => {
    const id = await fixture("RLS_ORDER_BUYER_SUBMITTED_ID", "submitted");
    const { error } = await buyer.from("marketplace_orders").update({ status: "completed" }).eq("id", id);
    expect(error).toBeNull();
    expect(await readStatus(id)).toBe("completed");
  });

  it.skipIf(!process.env.RLS_ORDER_SELLER_SUBMITTED_ID)("seller cannot complete their submitted order", async () => {
    const id = await fixture("RLS_ORDER_SELLER_SUBMITTED_ID", "submitted");
    const { error } = await seller.from("marketplace_orders").update({ status: "completed" }).eq("id", id);
    expect(error?.code).toBe("42501");
    expect(await readStatus(id)).toBe("submitted");
  });

  it.skipIf(!process.env.RLS_ORDER_PENDING_ID)("buyer cannot complete an unsubmitted order", async () => {
    const id = await fixture("RLS_ORDER_PENDING_ID", "pending");
    const { error } = await buyer.from("marketplace_orders").update({ status: "completed" }).eq("id", id);
    expect(error?.code).toBe("42501");
    expect(await readStatus(id)).toBe("pending");
  });

  it.skipIf(!process.env.RLS_ORDER_DISPUTED_ID || adminGate?.status !== "ok")("authorized admin resolves a disputed order", async () => {
    if (!admin) throw new Error("Dedicated admin test account required");
    const id = await fixture("RLS_ORDER_DISPUTED_ID", "disputed");
    const { error } = await admin.from("marketplace_orders").update({ status: "completed" }).eq("id", id);
    expect(error).toBeNull();
    expect(await readStatus(id)).toBe("completed");
  });
});