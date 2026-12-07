import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { communityConfig, communityUiOrigin } from "../../tests/security/communityEnv";
import { createRlsFetch } from "../../tests/security/rlsEnvGate";

const config = communityConfig(process.env); // Gate BEFORE any dynamic SDK import.
const origin = config ? communityUiOrigin(process.env) : "http://localhost:8080";
// Never record passwords/sessions in Playwright traces, failure screenshots or videos.
test.use({ trace: "off", screenshot: "off", video: "off" });
test.describe.configure({ mode: "serial", retries: 0, timeout: 120_000 });
test.skip(!config, "Isolated community credentials/forum/tag fixtures unavailable");
test.beforeAll(async ({}, info) => {
  if (config && info.config.workers !== 1)
    throw new Error("Community fixtures are shared across desktop/mobile: use --workers=1 and do not run the database suite concurrently");
});

async function loginClient(credentials: { email: string; password: string }) {
  if (!config) throw new Error("Isolated configuration required");
  const { createClient } = await import("@supabase/supabase-js");
  const client = createClient(config.backend.url, config.backend.anonKey, {
    global: { fetch: createRlsFetch(config.backend) },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const signed = await client.auth.signInWithPassword(credentials);
  if (signed.error || !signed.data.user) throw new Error("Disposable community login failed");
  return { client, id: signed.data.user.id };
}

async function confine(context: BrowserContext, blocked: string[]) {
  if (!config) throw new Error("Isolated configuration required");
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    const appAsset = url.origin === origin && !/^\/(_port_|auth\/|rest\/|functions\/)/.test(url.pathname);
    const database = url.origin === config.backend.url && /^\/(auth|rest)\/v1\//.test(url.pathname);
    if (database) {
      // route.fetch follows redirects by default: explicitly disable and reject them.
      const response = await route.fetch({ maxRedirects: 0 });
      if (response.status() >= 300 && response.status() < 400) {
        blocked.push("backend redirect"); await route.abort();
      } else await route.fulfill({ response });
    } else if (appAsset) await route.continue();
    else if (/\/functions\/v1\//.test(url.pathname)) {
      await route.fulfill({ status: 503, contentType: "application/json", body: '{"error":"External services mocked in community tests"}' });
    } else {
      blocked.push("non-isolated request"); await route.abort();
    }
  });
  // Live transport authorization is NOT claimed; hook subscriptions are tested offline.
  await context.routeWebSocket(/.*/, socket => socket.close());
}

async function loginUi(page: Page, credentials: { email: string; password: string }) {
  await page.goto(`${origin}/auth`);
  await page.locator("#login-email").fill(credentials.email);
  await page.locator("#login-password").fill(credentials.password);
  await page.getByRole("button", { name: "تسجيل الدخول", exact: true }).click();
  await expect(page).not.toHaveURL(/\/auth/);
}
async function balance(client: SupabaseClient, id: string) {
  const r = await client.from("profiles").select("points").eq("user_id", id).single();
  expect(r.error).toBeNull(); return Number(r.data?.points);
}
async function checkMobile(page: Page) {
  const size = page.viewportSize();
  if (size && size.width < 600) {
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    const heading = page.getByRole("heading", { level: 1 }).first();
    await expect(heading).toBeVisible();
    const box = await heading.boundingBox();
    expect(box).not.toBeNull();
    if (box) { expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(size.width + 1); }
  }
}

test("A onboards, asks, tags, bookmarks; B discovers, replies, votes; A accepts @mobile", async ({ page, browser }, info) => {
  if (!config) throw new Error("Isolated config required");
  const run = `community-test-${crypto.randomUUID()}`;
  const a = await loginClient(config.backend.userA), b = await loginClient(config.backend.userB);
  for (const account of [a, b]) {
    const role = await account.client.rpc("is_forum_mod", { _user_id: account.id });
    expect(role.error).toBeNull(); expect(role.data).toBe(false);
  }
  const forum = await a.client.from("forums").select("slug,is_active").eq("id", config.forumId).single();
  expect(forum.error).toBeNull(); expect(forum.data?.is_active).toBe(true);
  const tag = await a.client.from("forum_tags").select("name").eq("id", config.tagId).single(); expect(tag.error).toBeNull();
  const prefs = await a.client.from("profiles").select("onboarding_completed,primary_goal,experience_level,preferred_tracks,full_name,username,bio,skills,portfolio_url,github_url,linkedin_url").eq("user_id", a.id).single();
  expect(prefs.error).toBeNull();
  expect(prefs.data?.onboarding_completed).toBe(false);
  expect(prefs.data?.preferred_tracks ?? []).toEqual([]);
  const aBefore = await balance(a.client, a.id), bBefore = await balance(b.client, b.id);
  const blocked: string[] = [], errors: string[] = [];
  const bContext = await browser.newContext({ viewport: page.viewportSize() ?? undefined, locale: "ar", isMobile: info.project.name === "mobile" });
  const bp = await bContext.newPage();
  for (const p of [page, bp]) p.on("pageerror", () => errors.push("page runtime error"));
  await confine(page.context(), blocked); await confine(bContext, blocked);
  let topicId = "";
  try {
    await loginUi(page, config.backend.userA);
    await page.goto(`${origin}/onboarding`);
    await page.getByRole("button", { name: "لنبدأ" }).click();
    await page.getByRole("button", { name: "أتعلم البرمجة", exact: true }).click();
    await page.getByRole("button", { name: "التالي", exact: true }).click();
    await page.getByRole("button", { name: "مبتدئ", exact: true }).click();
    await page.getByRole("button", { name: "التالي", exact: true }).click();
    await page.getByRole("button", { name: "Frontend", exact: true }).click();
    await page.getByRole("button", { name: "التالي", exact: true }).click();
    await page.getByPlaceholder("الاسم الظاهر", { exact: true }).fill(run);
    await page.getByRole("button", { name: "إنهاء", exact: true }).click();
    await expect(page.getByRole("heading", { name: "جاهز — أهلًا بك في المجتمع" })).toBeVisible();
    const saved = await a.client.from("profiles").select("onboarding_completed,primary_goal").eq("user_id", a.id).single();
    expect(saved.error).toBeNull(); expect(saved.data).toEqual({ onboarding_completed: true, primary_goal: "learn" });
    await page.goto(`${origin}/forums/new?forum=${config.forumId}&type=question`);
    await page.getByPlaceholder("عنوان واضح ومختصر").fill(run);
    await page.getByPlaceholder("اشرح تفاصيل موضوعك…").fill(`${run}: How can we verify a community workflow safely?`);
    await page.getByText(`#${tag.data?.name}`, { exact: true }).click();
    await page.getByRole("button", { name: "نشر", exact: true }).click();
    await expect(page.getByRole("heading", { name: run, exact: true })).toBeVisible();
    topicId = new URL(page.url()).pathname.split("/").at(-1) ?? "";
    expect(topicId).toMatch(/^[0-9a-f-]{36}$/);
    await expect(page.getByRole("link", { name: `#${tag.data?.name}`, exact: true })).toBeVisible();
    await page.getByRole("button", { name: "حفظ", exact: true }).click();
    await expect(page.getByRole("button", { name: "محفوظ", exact: true })).toBeVisible();
    const bookmark = await a.client.from("forum_bookmarks").select("id").eq("topic_id", topicId).eq("user_id", a.id).single(); expect(bookmark.error).toBeNull();
    const tags = await a.client.from("forum_topic_tags").select("tag_id").eq("topic_id", topicId);
    expect(tags.error).toBeNull(); expect(tags.data).toEqual([{ tag_id: config.tagId }]);
    await checkMobile(page);
    await loginUi(bp, config.backend.userB);
    await bp.goto(`${origin}/forums/${forum.data?.slug}`);
    await bp.getByPlaceholder("ابحث داخل المنتدى…").fill(run);
    await bp.getByRole("link").filter({ has: bp.getByRole("heading", { name: run, exact: true }) }).click();
    const content = `${run}: Use disposable accounts and verify the stored results.`;
    await bp.getByPlaceholder("اكتب ردك…").fill(content);
    await bp.getByRole("button", { name: "نشر الرد", exact: true }).click();
    await expect(bp.getByText(content, { exact: true })).toBeVisible();
    // Existing upvote buttons lack accessible labels; select the actual ArrowUp icon, not a guessed index.
    await bp.locator("button").filter({ has: bp.locator("svg.lucide-arrow-up") }).first().click();
    await expect.poll(() => balance(a.client, a.id)).toBe(aBefore + 7);
    const privateRows = await b.client.from("forum_bookmarks").select("id").eq("user_id", a.id).eq("topic_id", topicId);
    expect(privateRows.error).toBeNull(); expect(privateRows.data).toEqual([]);
    await page.reload();
    await expect(page.getByText(content, { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "اختر كحل", exact: true }).click();
    await expect(page.getByText("تم الحل", { exact: true })).toBeVisible();
    const stored = await b.client.from("forum_topics").select("status,solved_reply_id,score,replies_count").eq("id", topicId).single();
    expect(stored.error).toBeNull(); expect(stored.data).toMatchObject({ status: "solved", score: 1, replies_count: 1 });
    const reply = await b.client.from("forum_replies").select("id,is_solution").eq("topic_id", topicId).eq("author_id", b.id).single();
    expect(reply.error).toBeNull(); expect(reply.data?.is_solution).toBe(true); expect(stored.data?.solved_reply_id).toBe(reply.data?.id);
    expect(await balance(b.client, b.id)).toBe(bBefore + 18);
    const path = `/forums/${forum.data?.slug}/${topicId}`;
    const notifications = await b.client.from("user_notifications").select("user_id,actor_id,type").eq("link", path);
    expect(notifications.error).toBeNull(); expect(notifications.data).toEqual([{ user_id: b.id, actor_id: a.id, type: "topic_solved" }]);
    const foreign = await b.client.from("user_notifications").select("id").eq("user_id", a.id).eq("link", path);
    expect(foreign.error).toBeNull(); expect(foreign.data).toEqual([]);
    await bp.reload(); await expect(bp.getByText("تم الحل", { exact: true })).toBeVisible(); await checkMobile(bp);
    expect(blocked).toEqual([]); expect(errors).toEqual([]);
    await page.screenshot({ path: info.outputPath("accepted-question.png") });
  } finally {
    // Capture even a topic created just before a failing navigation assertion.
    if (!topicId) {
      const found = await a.client.from("forum_topics").select("id").eq("author_id", a.id).eq("title", run).maybeSingle();
      topicId = found.data?.id ?? "";
    }
    if (topicId) {
      const removed = await a.client.from("forum_topics").delete().eq("id", topicId).eq("author_id", a.id).eq("title", run).select("id");
      expect(removed.error).toBeNull(); expect(removed.data).toHaveLength(1);
      for (const client of [a.client, b.client]) expect((await client.from("user_notifications").delete().eq("link", `/forums/${forum.data?.slug}/${topicId}`)).error).toBeNull();
    }
    if (prefs.data) expect((await a.client.from("profiles").update(prefs.data).eq("user_id", a.id)).error).toBeNull();
    await bContext.close();
    await a.client.auth.signOut({ scope: "local" }); await b.client.auth.signOut({ scope: "local" });
  }
});

test("moderator reviews a reported topic and locks it through the authorized UI @mobile", async ({ page }, info) => {
  test.skip(!config?.moderator, "Dedicated test moderator unavailable");
  if (!config?.moderator) throw new Error("Dedicated moderator required");
  const run = `community-test-${crypto.randomUUID()}`;
  const a = await loginClient(config.backend.userA), b = await loginClient(config.backend.userB), mod = await loginClient(config.moderator);
  const role = await mod.client.rpc("is_forum_mod", { _user_id: mod.id }); expect(role.error).toBeNull(); expect(role.data).toBe(true);
  const result = await a.client.from("forum_topics").insert({ author_id: a.id, forum_id: config.forumId, type: "question", title: run, content: run }).select("id").single();
  expect(result.error).toBeNull(); const id = result.data?.id; if (!id) throw new Error("Topic fixture absent");
  const blocked: string[] = []; await confine(page.context(), blocked);
  try {
    // Report preparation uses B's public authenticated API. TopicDetail's report button is currently toast-only.
    expect((await b.client.from("forum_reports").insert({ topic_id: id, reporter_id: b.id, reason: "spam", details: run })).error).toBeNull();
    await loginUi(page, config.moderator); await page.goto(`${origin}/moderation`);
    const card = page.locator("div.rounded-lg").filter({ has: page.getByText(run, { exact: true }) }).filter({ has: page.getByRole("button", { name: "إغلاق", exact: true }) }).last();
    await expect(card).toBeVisible();
    await card.getByRole("button", { name: "إغلاق", exact: true }).click();
    await expect.poll(async () => {
      const read = await a.client.from("forum_topics").select("is_locked").eq("id", id).single(); expect(read.error).toBeNull(); return read.data?.is_locked;
    }).toBe(true);
    await card.getByRole("button", { name: "قبول", exact: true }).click();
    await expect.poll(async () => {
      const r = await mod.client.from("forum_reports").select("status,reviewed_by").eq("topic_id", id).eq("details", run).single(); expect(r.error).toBeNull(); return r.data;
    }).toEqual({ status: "accepted", reviewed_by: mod.id });
    expect((await b.client.from("forum_replies").insert({ topic_id: id, author_id: b.id, content: run })).error).not.toBeNull();
    await checkMobile(page); expect(blocked).toEqual([]);
    await page.screenshot({ path: info.outputPath("moderation-complete.png") });
  } finally {
    expect((await mod.client.from("forum_topics").delete().eq("id", id).eq("title", run).select("id")).data).toHaveLength(1);
    for (const c of [a.client, b.client, mod.client]) await c.auth.signOut({ scope: "local" });
  }
});
