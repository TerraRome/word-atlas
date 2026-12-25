#!/usr/bin/env node
/**
 * Playwright E2E smoke test suite for Word Atlas.
 *
 * Runs against a locally spawned `vite preview` server serving `dist/` and
 * verifies core user journeys with zero uncaught JS exceptions (`pageerror`)
 * and zero unexpected console errors. Sparse-excluded local media assets
 * (`public/atlas/img/`, `thumb/`, `audio/`, `brand/`, `sfx/`) may return 404
 * in lightweight local clones and are ignored in resource-error checks.
 */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOST = "127.0.0.1";
const PORT = Number(process.env.E2E_PORT || 4173);
const BASE_URL = `http://${HOST}:${PORT}`;

const EXPECTED_MEDIA_404_RE = /\/(?:atlas\/(?:img|thumb|audio)|brand|sfx|local)\//;

function isExpectedMediaConsoleError(msg) {
  const text = msg.text();
  const url = msg.location()?.url || "";
  if (EXPECTED_MEDIA_404_RE.test(url) || EXPECTED_MEDIA_404_RE.test(text)) return true;
  if (/status of 404/i.test(text) && !/\/(?:atlas\/index\.json|atlas\/entries\/|assets\/)/.test(url)) {
    return true;
  }
  return false;
}

function ensureDistBuilt() {
  const distIndex = path.join(ROOT, "dist", "index.html");
  if (fs.existsSync(distIndex)) return;
  console.log("dist/index.html not found; running `npm run build`...");
  const res = spawnSync(process.platform === "win32" ? "npm.cmd" : "npm", ["run", "build"], {
    cwd: ROOT,
    stdio: "inherit",
  });
  if (res.status !== 0) {
    throw new Error(`npm run build failed with exit code ${res.status}`);
  }
}

async function waitForServer(url, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Preview server is still starting.
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for preview server at ${url}`);
}

function startPreviewServer() {
  const viteBin = path.join(ROOT, "node_modules", "vite", "bin", "vite.js");
  const child = spawn(process.execPath, [viteBin, "preview", "--host", HOST, "--port", String(PORT), "--strictPort"], {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stderr = "";
  child.stderr.on("data", (chunk) => {
    stderr += chunk.toString();
  });
  return {
    child,
    getStderr: () => stderr,
  };
}

async function stopPreviewServer(child) {
  if (!child || child.exitCode !== null || child.killed) return;
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
        // Ignore if already exited.
      }
      resolve();
    }, 3000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
    try {
      child.kill("SIGTERM");
    } catch {
      clearTimeout(timer);
      resolve();
    }
  });
}

async function launchBrowser() {
  const execPath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  if (execPath) {
    return chromium.launch({ headless: true, executablePath: execPath });
  }
  try {
    return await chromium.launch({ headless: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!/Executable doesn't exist/i.test(msg)) throw err;
    // Fallback to locally installed Google Chrome when Playwright-managed browser isn't downloaded.
    return chromium.launch({ headless: true, channel: "chrome" });
  }
}

function attachErrorCollectors(page) {
  const pageErrors = [];
  const consoleErrors = [];
  const criticalHttpErrors = [];

  page.on("pageerror", (err) => {
    pageErrors.push(err instanceof Error ? `${err.name}: ${err.message}` : String(err));
  });
  page.on("console", (msg) => {
    if (msg.type() === "error" && !isExpectedMediaConsoleError(msg)) {
      consoleErrors.push(`${msg.text()} (${msg.location()?.url || "unknown"})`);
    }
  });
  page.on("response", (res) => {
    const status = res.status();
    const url = res.url();
    if (status >= 400 && !EXPECTED_MEDIA_404_RE.test(url)) {
      criticalHttpErrors.push(`${status} ${url}`);
    }
  });

  return { pageErrors, consoleErrors, criticalHttpErrors };
}

async function dismissSplashAndOnboarding(page) {
  await page.locator(".app").waitFor({ state: "visible", timeout: 15_000 });

  // Splash is lazy-loaded and appears once per day on root route `#/`.
  const splashSkip = page.locator(".splash .splash-skip");
  if (await splashSkip.waitFor({ state: "visible", timeout: 3_000 }).then(() => true).catch(() => false)) {
    await splashSkip.click();
    await page.locator(".splash").waitFor({ state: "detached", timeout: 6_000 });
  }

  // Onboarding is also lazy-loaded and appears on first visit once Splash closes.
  const onboardBtn = page.locator(".onboard button.btn-primary");
  if (await onboardBtn.waitFor({ state: "visible", timeout: 3_000 }).then(() => true).catch(() => false)) {
    await onboardBtn.click();
    await page.locator(".onboard").waitFor({ state: "detached", timeout: 5_000 });
  }
}

async function runJourney(name, fn) {
  const t0 = Date.now();
  await fn();
  console.log(`  PASS  ${name} (${Date.now() - t0}ms)`);
}

async function main() {
  ensureDistBuilt();

  const { child: server, getStderr } = startPreviewServer();
  let browser = null;

  const cleanupSignal = async () => {
    await browser?.close().catch(() => {});
    await stopPreviewServer(server);
    process.exit(1);
  };
  process.once("SIGINT", cleanupSignal);
  process.once("SIGTERM", cleanupSignal);

  try {
    await waitForServer(BASE_URL);
    browser = await launchBrowser();
    console.log(`Running E2E smoke tests against ${BASE_URL} (Chromium ${browser.version()})`);

    // Desktop context for journeys 1-6 (reducedMotion keeps Splash/CSS/ViewTransitions deterministic in CI).
    const desktop = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      reducedMotion: "reduce",
    });
    const page = await desktop.newPage();
    const desktopErrors = attachErrorCollectors(page);

    await runJourney("1. Today Page renders greeting & daily journey card", async () => {
      await page.goto(`${BASE_URL}/#/`, { waitUntil: "domcontentloaded" });
      await dismissSplashAndOnboarding(page);

      const greeting = page.locator("header.greet h1.display");
      await greeting.waitFor({ state: "visible", timeout: 10_000 });
      const greetText = (await greeting.textContent())?.trim() || "";
      assert.match(greetText, /penjelajah/i, `Expected greeting to include penjelajah, got: ${greetText}`);

      const journey = page.locator("section.journey");
      await journey.waitFor({ state: "visible", timeout: 10_000 });
      const cta = journey.locator(".journey-actions .btn-primary");
      await cta.waitFor({ state: "visible", timeout: 5_000 });
      assert.ok(((await cta.textContent()) || "").trim().length > 0, "Expected non-empty journey CTA");
    });

    await runJourney("2. Atlas Search & multi-sense lookup ('melilitkan' -> 'wind' sheet)", async () => {
      await page.goto(`${BASE_URL}/#/atlas`, { waitUntil: "domcontentloaded" });
      await page.locator(".page.atlas").waitFor({ state: "visible", timeout: 10_000 });

      const searchInput = page.locator('.page.atlas input[placeholder*="Cari"]');
      await searchInput.waitFor({ state: "visible", timeout: 5_000 });
      await searchInput.fill("melilitkan");

      // Secondary Indonesian sense "melilitkan" must match headword "wind".
      const windTile = page
        .locator(".vgrid button.tile")
        .filter({ has: page.locator(".tile-word", { hasText: /^wind$/ }) })
        .first();
      await windTile.waitFor({ state: "visible", timeout: 10_000 });
      await windTile.click();

      const sheet = page.locator('.sheet[role="dialog"]');
      await sheet.waitFor({ state: "visible", timeout: 10_000 });

      const headword = sheet.locator(".headword");
      await headword.waitFor({ state: "visible", timeout: 10_000 });
      assert.equal((await headword.textContent())?.trim(), "wind", "Expected word sheet headword to be 'wind'");

      const senses = sheet.locator("ol.senses li");
      const senseCount = await senses.count();
      assert.ok(senseCount >= 2, `Expected multiple senses for 'wind', got ${senseCount}`);
      const sensesText = (await sheet.locator("ol.senses").textContent()) || "";
      assert.match(sensesText, /melilitkan/i, `Expected 'wind' senses to contain 'melilitkan', got: ${sensesText}`);

      await sheet.locator("button.sheet-close").click();
      await sheet.waitFor({ state: "detached", timeout: 5_000 });
    });

    await runJourney("3. Learn Page starts session and renders word card or quiz", async () => {
      await page.goto(`${BASE_URL}/#/`, { waitUntil: "domcontentloaded" });
      const startBtn = page.locator("section.journey .journey-actions .btn-primary");
      await startBtn.waitFor({ state: "visible", timeout: 10_000 });
      await startBtn.click();

      await page.locator(".learn .learn-stage").waitFor({ state: "visible", timeout: 10_000 });
      const stepView = page.locator(".learn-stage .intro, .learn-stage .quiz").first();
      await stepView.waitFor({ state: "visible", timeout: 10_000 });

      if (await page.locator(".learn-stage .intro").isVisible()) {
        const hw = (await page.locator(".learn-stage .intro .headword").textContent())?.trim() || "";
        assert.ok(hw.length > 0, "Expected non-empty headword on Learn intro card");
      } else {
        await page.locator(".learn-stage .quiz .prompt").waitFor({ state: "visible", timeout: 5_000 });
      }

      // Pause and return to Today cleanly.
      await page.locator('.learn-top button[aria-label="Jeda dan kembali"]').click();
      await page.locator(".page.today").waitFor({ state: "visible", timeout: 10_000 });
    });

    await runJourney("4. Practice Page renders studio & starts typing stage", async () => {
      await page.goto(`${BASE_URL}/#/practice`, { waitUntil: "domcontentloaded" });
      await page.locator(".page.practice").waitFor({ state: "visible", timeout: 10_000 });

      const modeCount = await page.locator(".mode-cards .mode-card").count();
      assert.equal(modeCount, 3, `Expected 3 practice mode cards, got ${modeCount}`);

      const startRound = page.locator(".page.practice button.btn-primary", { hasText: "Mulai ronde" });
      await startRound.waitFor({ state: "visible", timeout: 5_000 });
      assert.ok(await startRound.isEnabled(), "Expected 'Mulai ronde' button to be enabled");
      await startRound.click();

      await page.locator(".page.practice.typing .typing-stage").waitFor({ state: "visible", timeout: 10_000 });
      await page.locator(".typing-stage input.typing-input").waitFor({ state: "attached", timeout: 5_000 });
    });

    await runJourney("5. Me Page renders semantic <dl class='stat-strip'> & settings", async () => {
      await page.goto(`${BASE_URL}/#/me`, { waitUntil: "domcontentloaded" });
      await page.locator(".page.me").waitFor({ state: "visible", timeout: 10_000 });

      const statStrip = page.locator("dl.stat-strip");
      await statStrip.waitFor({ state: "visible", timeout: 5_000 });
      const dtCount = await statStrip.locator("dt").count();
      const ddCount = await statStrip.locator("dd").count();
      assert.equal(dtCount, 5, `Expected 5 <dt> entries in dl.stat-strip, got ${dtCount}`);
      assert.equal(ddCount, 5, `Expected 5 <dd> entries in dl.stat-strip, got ${ddCount}`);

      const settingsPanel = page.locator("section.panel.settings");
      await settingsPanel.waitFor({ state: "visible", timeout: 5_000 });
      const switchCount = await settingsPanel.locator('input[role="switch"]').count();
      assert.ok(switchCount >= 4, `Expected >= 4 settings switches, got ${switchCount}`);
      const segmentedButtons = await settingsPanel.locator(".segmented button").count();
      assert.ok(segmentedButtons >= 10, `Expected settings segmented controls, got ${segmentedButtons}`);
    });

    await runJourney("6. Language switch (ID -> ZH -> reload -> ID) preserves progress & active session", async () => {
      // Ensure both graded card progress and an active session exist before switching.
      await page.goto(`${BASE_URL}/#/learn`, { waitUntil: "domcontentloaded" });
      await page.locator(".learn .learn-stage").waitFor({ state: "visible", timeout: 10_000 });

      for (let i = 0; i < 8; i++) {
        const stepView = page.locator(".learn-stage .intro, .learn-stage .quiz").first();
        await stepView.waitFor({ state: "visible", timeout: 10_000 });
        if (await page.locator(".learn-stage .quiz").isVisible()) break;
        await page.locator(".learn-stage .intro button.btn-primary").click();
      }

      const firstOption = page.locator(".learn-stage .quiz button.option").first();
      await firstOption.waitFor({ state: "visible", timeout: 10_000 });
      await firstOption.click();

      const nextBtn = page.locator(".learn-stage .quiz .feedback button.btn-xl");
      await nextBtn.waitFor({ state: "visible", timeout: 5_000 });
      await nextBtn.click();

      await page.locator('.learn-top button[aria-label="Jeda dan kembali"]').click();
      await page.locator(".page.today").waitFor({ state: "visible", timeout: 10_000 });

      // Go to Saya page and snapshot stored progress once flushed to localStorage.
      await page.goto(`${BASE_URL}/#/me`, { waitUntil: "domcontentloaded" });
      await page.locator(".page.me").waitFor({ state: "visible", timeout: 10_000 });

      await page.waitForFunction(() => {
        const raw = localStorage.getItem("word-atlas:v2:word-atlas-open");
        if (!raw) return false;
        const p = JSON.parse(raw);
        return p && p.session && Object.keys(p.cards || {}).length >= 1;
      }, undefined, { timeout: 10_000 });

      const progressBefore = await page.evaluate(() => JSON.parse(localStorage.getItem("word-atlas:v2:word-atlas-open") || "null"));
      assert.ok(progressBefore && Object.keys(progressBefore.cards).length >= 1, "Expected >= 1 graded card before language switch");
      assert.ok(progressBefore.session && progressBefore.session.steps.length > 0, "Expected active session before language switch");

      const heading = page.locator(".page.me header.page-head h1.display");
      assert.equal((await heading.textContent())?.trim(), "Langit bintangmu", "Expected Indonesian heading on Saya page");

      // Switch to 中文 (triggers page reload).
      const zhBtn = page.locator('section.panel.settings button[lang="zh-CN"]');
      await zhBtn.waitFor({ state: "visible", timeout: 5_000 });
      await Promise.all([page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 15_000 }), zhBtn.click()]);

      await heading.waitFor({ state: "visible", timeout: 10_000 });
      assert.equal((await heading.textContent())?.trim(), "你的星空", "Expected Chinese heading after switching to 中文");
      assert.equal((await page.locator(".page.me header.page-head .eyebrow").textContent())?.trim(), "我的");
      assert.equal(await page.locator('section.panel.settings button[lang="zh-CN"]').getAttribute("aria-pressed"), "true");
      const zhNavText = (await page.locator("header.topbar nav").textContent()) || "";
      assert.match(zhNavText, /今日/, `Expected Chinese nav text, got: ${zhNavText}`);
      assert.match(zhNavText, /图鉴/, `Expected Chinese nav text, got: ${zhNavText}`);

      // Reload and verify Chinese persists.
      await page.reload({ waitUntil: "domcontentloaded" });
      await heading.waitFor({ state: "visible", timeout: 10_000 });
      assert.equal((await heading.textContent())?.trim(), "你的星空", "Expected Chinese heading to persist after reload");
      assert.equal(await page.locator('section.panel.settings button[lang="zh-CN"]').getAttribute("aria-pressed"), "true");

      // Switch back to Bahasa Indonesia (triggers page reload).
      const idBtn = page.locator('section.panel.settings button[lang="id"]');
      await idBtn.waitFor({ state: "visible", timeout: 5_000 });
      await Promise.all([page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 15_000 }), idBtn.click()]);

      await heading.waitFor({ state: "visible", timeout: 10_000 });
      assert.equal((await heading.textContent())?.trim(), "Langit bintangmu", "Expected Indonesian heading after switching back");
      assert.equal(await page.locator('section.panel.settings button[lang="id"]').getAttribute("aria-pressed"), "true");
      const idNavText = (await page.locator("header.topbar nav").textContent()) || "";
      assert.match(idNavText, /Hari ini/, `Expected Indonesian nav text, got: ${idNavText}`);
      assert.match(idNavText, /Atlas/, `Expected Indonesian nav text, got: ${idNavText}`);

      // Verify stored progress (cards, session, days, etc.) is identical.
      const progressAfter = await page.evaluate(() => JSON.parse(localStorage.getItem("word-atlas:v2:word-atlas-open") || "null"));
      assert.deepEqual(progressAfter, progressBefore, "Expected stored progress and session to be identical after ID -> ZH -> ID switch");
    });

    assert.deepEqual(desktopErrors.pageErrors, [], `Desktop uncaught pageerrors: ${desktopErrors.pageErrors.join("; ")}`);
    assert.deepEqual(desktopErrors.consoleErrors, [], `Desktop unexpected console errors: ${desktopErrors.consoleErrors.join("; ")}`);
    assert.deepEqual(desktopErrors.criticalHttpErrors, [], `Desktop critical HTTP errors: ${desktopErrors.criticalHttpErrors.join("; ")}`);
    await desktop.close();

    // Mobile context (375x812) for journey 7.
    const mobile = await browser.newContext({
      viewport: { width: 375, height: 812 },
      reducedMotion: "reduce",
    });
    const mPage = await mobile.newPage();
    const mobileErrors = attachErrorCollectors(mPage);

    await runJourney("7. Mobile viewport (375x812) renders Today & Atlas without horizontal overflow", async () => {
      await mPage.goto(`${BASE_URL}/#/`, { waitUntil: "domcontentloaded" });
      await dismissSplashAndOnboarding(mPage);
      await mPage.locator(".page.today section.journey").waitFor({ state: "visible", timeout: 10_000 });
      await mPage.locator("nav.tabbar").waitFor({ state: "visible", timeout: 5_000 });

      const todayMetrics = await mPage.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      assert.ok(
        todayMetrics.scrollWidth <= todayMetrics.clientWidth + 2,
        `Mobile Today overflow: scrollWidth=${todayMetrics.scrollWidth} > clientWidth=${todayMetrics.clientWidth} + 2`,
      );

      await mPage.goto(`${BASE_URL}/#/atlas`, { waitUntil: "domcontentloaded" });
      await mPage.locator(".page.atlas .vgrid").waitFor({ state: "visible", timeout: 10_000 });

      const atlasMetrics = await mPage.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      assert.ok(
        atlasMetrics.scrollWidth <= atlasMetrics.clientWidth + 2,
        `Mobile Atlas overflow: scrollWidth=${atlasMetrics.scrollWidth} > clientWidth=${atlasMetrics.clientWidth} + 2`,
      );
    });

    assert.deepEqual(mobileErrors.pageErrors, [], `Mobile uncaught pageerrors: ${mobileErrors.pageErrors.join("; ")}`);
    assert.deepEqual(mobileErrors.consoleErrors, [], `Mobile unexpected console errors: ${mobileErrors.consoleErrors.join("; ")}`);
    assert.deepEqual(mobileErrors.criticalHttpErrors, [], `Mobile critical HTTP errors: ${mobileErrors.criticalHttpErrors.join("; ")}`);
    await mobile.close();

    console.log("All 7 E2E smoke journeys passed with 0 pageerrors and 0 unexpected console errors.");
  } catch (err) {
    const serverErr = getStderr().trim();
    if (serverErr) {
      console.error("Preview server stderr:\n" + serverErr);
    }
    throw err;
  } finally {
    await browser?.close().catch(() => {});
    await stopPreviewServer(server);
  }
}

main().catch((err) => {
  console.error("E2E smoke suite failed:", err);
  process.exit(1);
});
