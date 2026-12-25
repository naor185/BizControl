// The isolated test environment's Playwright settings (web/tests/sandbox — run it through tests/sandbox/run.mjs, which
// starts the local stand-in and both apps with the network guard). One worker, in order — the apps compile each page
// on first visit. Baselines (the "before" of the redesign) are kept outside the repository, in the audit's folder —
// synthetic data only, but images don't belong in a public repo. A missing baseline is written; an existing one is
// compared to (0.2% of pixels may differ — antialiasing).
import { defineConfig } from "@playwright/test";
import os from "node:os";
import path from "node:path";

const SHOTS = process.env.SANDBOX_SHOTS_DIR || path.join(os.homedir(), "Documents", "BizControl 2.0 Audit", "Screenshots", "baseline");
const RUN_DIR = process.env.SANDBOX_RUN_DIR || path.join("test-results", "sandbox");

export default defineConfig({
    testDir: "./tests/sandbox",
    testMatch: /.*\.spec\.ts$/,
    fullyParallel: false,
    workers: 1,
    retries: 0,
    timeout: 120_000,
    reporter: [["list"], ["json", { outputFile: path.join(RUN_DIR, "playwright.json") }]],
    outputDir: path.join("test-results", "sandbox-artifacts"),
    snapshotPathTemplate: path.join(SHOTS, "{projectName}", "{arg}{ext}"),
    updateSnapshots: "missing",
    expect: { toHaveScreenshot: { animations: "disabled", caret: "hide", maxDiffPixelRatio: 0.002, scale: "css",
        stylePath: path.join(__dirname, "tests", "sandbox", "screenshot.css") } },
    use: {
        channel: "chrome",                                   // the computer's own Chrome — nothing downloaded
        headless: true,
        serviceWorkers: "block",
        locale: "he-IL",
        timezoneId: "Asia/Jerusalem",
        colorScheme: "light",
        trace: "off",
    },
    projects: [
        { name: "desktop", use: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
        { name: "mobile", use: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } },
    ],
});
