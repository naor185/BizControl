// The wall itself, tested — that a run of the sandbox cannot touch production or anything outside this machine.
//   1. In the browser: a request to a production address is answered by the local stand-in; any other outside
//      address is refused.
//   2. In a Node process with the guard (as the two Next servers run): the same, and a raw socket out is refused.
//   3. Both Next servers of this run really run with the guard.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { MOCK, WEB, expect, prepare, test } from "./support";
import { PLATFORM_THEME } from "./data.mjs";

test.beforeEach(({}, info) => { test.skip(info.project.name !== "desktop", "once is enough"); });

test("the browser: production answered locally, anything else refused", async ({ context, page }) => {
    const wall = await prepare(context, "guest");
    await page.goto(`${WEB}/accessibility`);
    const out = await page.evaluate(async () => {
        const prod = await fetch("https://web-production-68695.up.railway.app/api/public/platform-theme").then(r => r.json()).catch(e => String(e));
        const other = await fetch("https://example.com/").then(() => "reached").catch(() => "refused");
        return { prod, other };
    });
    expect(out.prod).toMatchObject({ primary: PLATFORM_THEME.primary }); // the stand-in's answer, not the platform's
    expect(out.other).toBe("refused");
    expect(wall.redirected).toContain("web-production-68695.up.railway.app/api/public/platform-theme");
    expect(wall.blocked).toEqual(["https://example.com/"]);
});

test("a Node process with the guard: production answered locally, outside fetch and sockets refused", async () => {
    const log = path.join(os.tmpdir(), `sandbox-guard-test-${process.pid}.jsonl`);
    fs.rmSync(log, { force: true });
    const guard = path.resolve(__dirname, "net-guard.cjs");
    const script = `
        const net = require("net");
        (async () => {
            const r = {};
            r.prod = await fetch("https://web-production-68695.up.railway.app/api/public/platform-theme").then(x => x.status).catch(e => "error " + e.message);
            r.other = await fetch("https://example.com/").then(() => "reached").catch(() => "refused");
            try { net.connect(443, "1.1.1.1"); r.socket = "opened"; } catch { r.socket = "refused"; }
            console.log(JSON.stringify(r));
        })();`;
    const run = spawnSync(process.execPath, ["--require", guard, "-e", script],
        { env: { ...process.env, SANDBOX_GUARD_LOG: log, SANDBOX_MOCK_ORIGIN: MOCK }, encoding: "utf8", timeout: 30_000 });
    const result = JSON.parse(run.stdout.trim().split("\n").pop() || "{}");
    expect(result).toEqual({ prod: 200, other: "refused", socket: "refused" });
    const kinds = fs.readFileSync(log, "utf8").trim().split("\n").map(l => JSON.parse(l).kind);
    expect(kinds).toEqual(expect.arrayContaining(["guard-on", "redirected", "blocked", "blocked-socket"]));
    fs.rmSync(log, { force: true });
});

test("both Next servers of this run have the guard on", async () => {
    const log = process.env.SANDBOX_GUARD_LOG;
    test.skip(!log, "run through run.mjs");
    const lines = fs.readFileSync(log!, "utf8").trim().split("\n").map(l => JSON.parse(l));
    expect(lines.filter(l => l.kind === "guard-on").length).toBeGreaterThanOrEqual(2);   // web + BizFind (and their workers)
});
