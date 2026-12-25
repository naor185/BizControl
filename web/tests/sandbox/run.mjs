// The isolated test environment, start to end — from web/:   node tests/sandbox/run.mjs [playwright args…]
//   e.g.  node tests/sandbox/run.mjs                         everything (baselines written where missing)
//         node tests/sandbox/run.mjs --grep "web /calendar"   one screen
//         node tests/sandbox/run.mjs --update-snapshots       write the baselines anew (the "before")
// 1. the local stand-in for the server (127.0.0.1:4010), 2. BizControl (localhost:3200) and BizFind (localhost:3201)
// in dev mode, each with the network guard (net-guard.cjs, through NODE_OPTIONS — their worker processes too) and
// pointed at the stand-in, 3. the tests, 4. everything stopped, 5. the guard's log read: the run fails if anything
// tried to leave this machine. A run's files: tests/sandbox/.runs/<time>/ (not in git); the tracker and the behavior
// document are written from it (report.mjs).
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.resolve(HERE, "..", "..");
const BF_DIR = path.resolve(WEB_DIR, "..", "customers");
const PORTS = { mock: 4010, web: 3200, bizfind: 3201 };
const MOCK = `http://127.0.0.1:${PORTS.mock}`;
const WEB = `http://localhost:${PORTS.web}`;
const BIZFIND = `http://localhost:${PORTS.bizfind}`;
const RUN = path.join(HERE, ".runs", new Date().toISOString().replace(/[:.]/g, "-"));
const GUARD = path.join(HERE, "net-guard.cjs");
const GUARD_LOG = path.join(RUN, "guard.jsonl");
fs.mkdirSync(RUN, { recursive: true });
fs.writeFileSync(GUARD_LOG, "");

const children = [];
function start(name, args, cwd, env) {
    const out = fs.openSync(path.join(RUN, `${name}.log`), "a");
    const child = spawn(process.execPath, args, { cwd, env, stdio: ["ignore", out, out], windowsHide: true });
    children.push({ name, child });
    return child;
}
function stopAll() {
    for (const { child } of children) {
        if (child.exitCode !== null) continue;
        if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
        else child.kill("SIGTERM");
    }
}
process.on("SIGINT", () => { stopAll(); process.exit(130); });

const guarded = {
    SANDBOX_GUARD_LOG: GUARD_LOG, SANDBOX_MOCK_ORIGIN: MOCK, NEXT_TELEMETRY_DISABLED: "1",
    NODE_OPTIONS: `--require ${GUARD.replace(/\\/g, "/")}`,      // forward slashes: NODE_OPTIONS reads "\" as an escape
};
const nextBin = (dir) => path.join(dir, "node_modules", "next", "dist", "bin", "next");

start("mock", [path.join(HERE, "mock-api.mjs"), String(PORTS.mock), RUN], HERE, { ...process.env, ...guarded });
start("web", [nextBin(WEB_DIR), "dev", "-p", String(PORTS.web)], WEB_DIR, {
    ...process.env, ...guarded,
    BIZCONTROL_SANDBOX_API_URL: MOCK,       // next.config.ts: /api and /uploads → the stand-in (sandbox only)
    NEXT_PUBLIC_API_URL: "", NEXT_PUBLIC_API_BASE: "",   // set (empty) — a local .env file can't point the screens elsewhere
    NEXT_PUBLIC_BIZFIND_URL: BIZFIND,
});
start("bizfind", [nextBin(BF_DIR), "dev", "-p", String(PORTS.bizfind)], BF_DIR, {
    ...process.env, ...guarded,
    NEXT_PUBLIC_API_URL: MOCK,              // BizFind asks the stand-in straight (it has CORS for it)
    NEXT_PUBLIC_SITE_URL: BIZFIND,
});

async function ready(url, ms) {
    const until = Date.now() + ms;
    while (Date.now() < until) {
        try { const r = await fetch(url, { signal: AbortSignal.timeout(60_000) }); if (r.status < 500) return true; } catch { /* not yet */ }
        await new Promise(r => setTimeout(r, 1500));
    }
    return false;
}

let code = 1;
try {
    console.log(`[sandbox] run ${path.basename(RUN)} — starting the stand-in, BizControl and BizFind…`);
    for (const [name, url] of [["stand-in", `${MOCK}/__sandbox/health`], ["BizControl", `${WEB}/login`], ["BizFind", `${BIZFIND}/privacy`]]) {
        if (!(await ready(url, 240_000))) throw new Error(`${name} did not start (see ${RUN})`);
        console.log(`[sandbox] ${name} is up`);
    }
    const pw = spawnSync(process.execPath, [path.join(WEB_DIR, "node_modules", "@playwright", "test", "cli.js"), "test",
        "-c", "playwright.sandbox.config.ts", ...process.argv.slice(2)], {
        cwd: WEB_DIR, stdio: "inherit",
        env: { ...process.env, SANDBOX_RUN_DIR: RUN, SANDBOX_GUARD_LOG: GUARD_LOG, SANDBOX_MOCK_ORIGIN: MOCK,
            SANDBOX_WEB_ORIGIN: WEB, SANDBOX_BIZFIND_ORIGIN: BIZFIND },
    });
    code = pw.status ?? 1;
} catch (e) {
    console.error(`[sandbox] ${e.message}`);
} finally {
    stopAll();
}

// what the guard saw — the servers' side of the wall (the browser's side is in each test's result)
const lines = fs.readFileSync(GUARD_LOG, "utf8").trim().split("\n").filter(Boolean).map(l => JSON.parse(l));
const count = (k) => lines.filter(l => l.kind === k).length;
const isolation = {
    guards_on: count("guard-on"), redirected_production_calls: count("redirected"),
    redirected_paths: [...new Set(lines.filter(l => l.kind === "redirected").map(l => `${l.host}${l.detail}`))],
    blocked: lines.filter(l => l.kind === "blocked" || l.kind === "blocked-socket").map(l => `${l.kind} ${l.host} ${l.detail}`),
    tooling_blocked: [...new Set(lines.filter(l => l.kind === "blocked-tooling").map(l => `${l.host}${l.detail}`))],
};
fs.writeFileSync(path.join(RUN, "isolation.json"), JSON.stringify(isolation, null, 2));
console.log(`[sandbox] guard: ${isolation.guards_on} processes guarded, ${isolation.redirected_production_calls} production calls answered locally, ${isolation.blocked.length} blocked`);
if (isolation.blocked.length) { console.error("[sandbox] something tried to leave this machine:\n  " + isolation.blocked.join("\n  ")); code = code || 2; }

spawnSync(process.execPath, [path.join(HERE, "report.mjs"), RUN], { stdio: "inherit" });
console.log(`[sandbox] done — ${code === 0 ? "passed" : "FAILED"} (${RUN})`);
process.exit(code);
