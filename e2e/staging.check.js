import { test, expect } from "@playwright/test";

// No real sign-in, magic link, or production API is used here:
// cross-origin requests are aborted or answered with synthetic
// dummy data, so nothing can touch real data.

test("staging shows the login gate and no board data when signed out", async ({ page, baseURL }) => {
  const appOrigin = new URL(baseURL).origin;
  const apiCalls = [];
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== appOrigin) apiCalls.push(url.href);
    return url.origin === appOrigin ? route.continue() : route.abort();
  });
  const resp = await page.goto("/smartboard/staging/", { waitUntil: "domcontentloaded" });
  expect(resp.status()).toBe(200);
  await expect(page.getByText("ステージング環境です")).toBeVisible();
  await expect(page.getByText("Googleログインが必要です")).toBeVisible();
  await expect(page.getByLabel("Smartboard")).toHaveCount(0);
  // The GAS is never called before sign-in (the Google script is
  // the only cross-origin request allowed to be attempted).
  expect(apiCalls.filter((u) => u.includes("script.google.com"))).toEqual([]);
});

test("before the first load lands it shows loading, not an all-dash board", async ({ page, baseURL }) => {
  const appOrigin = new URL(baseURL).origin;
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === appOrigin) return route.continue();
    if (url.hostname === "script.google.com") {
      // Hold the auth exchange open so the loading state is visible.
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ status: 401, error: "unauthorized" }),
      });
    }
    return route.abort();
  });
  await page.goto("/smartboard/staging/#share=synthetic-share", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("読み込み中です…")).toBeVisible();
  await expect(page.getByLabel("Smartboard")).toHaveCount(0);
  // The unrecognized link then lands on the expired-link gate.
  await expect(page.getByText("リンクの有効期限が切れています")).toBeVisible();
});

test("a synthetic magic link renders the board with dummy data", async ({ page, baseURL }) => {
  const appOrigin = new URL(baseURL).origin;
  const calls = [];
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === appOrigin) return route.continue();
    calls.push(url.href);
    if (url.hostname === "script.google.com") {
      const action = url.searchParams.get("action");
      const body = action === "smartboard_token"
        ? { statusboard_token: "synthetic-token" }
        : {
            ok: true,
            generatedAt: "2030-01-02T03:04:05+09:00",
            weather: { icon: "☀️", tempMin: 2, tempMax: 10, precipChance: 20 },
            events: { upcoming: [] },
            health: { sleepMinutes: 361, sleepAsOf: "2030-01-02", stepsPreviousDay: 12345, stepsAsOf: "2030-01-01" },
            asset: { deltaPercent: 0 },
            reader: { snsUnread: 4, snsUnreadBySns: { x: 0, instagram: 4, threads: 0 } },
            social: { followersDelta: 5 },
          };
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    }
    return route.abort();
  });
  await page.goto("/smartboard/staging/#share=synthetic-share", { waitUntil: "domcontentloaded" });
  await expect(page.getByLabel("Smartboard")).toBeVisible();
  await expect(page.getByText("フォロワー数")).toBeVisible();
  await expect(page.getByText("+5")).toBeVisible();
  await expect(page.getByText("6:01")).toBeVisible();
  // The token was delivered by the GAS after the magic link, and
  // the hash is gone from the address bar.
  expect(calls.some((u) => u.includes("action=smartboard_token"))).toBe(true);
  expect(page.url()).not.toContain("synthetic-share");
});

test("an all-null aggregate payload says so instead of a silent all-dash board", async ({ page, baseURL }) => {
  const appOrigin = new URL(baseURL).origin;
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === appOrigin) return route.continue();
    if (url.hostname === "script.google.com") {
      const action = url.searchParams.get("action");
      const body = action === "smartboard_token"
        ? { statusboard_token: "synthetic-token" }
        : {
            ok: true,
            generatedAt: "2030-01-02T03:04:05+09:00",
            weather: null,
            events: null,
            health: null,
            asset: null,
            reader: null,
            social: null,
          };
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    }
    return route.abort();
  });
  await page.goto("/smartboard/staging/?renderer=board-json#share=synthetic-share", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("データを取得できませんでした（全項目が空です）。")).toBeVisible();
});
