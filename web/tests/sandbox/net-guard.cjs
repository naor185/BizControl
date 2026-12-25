// The sandbox's network guard — loaded (node --require) into both Next servers of the isolated test environment
// (web/tests/sandbox/run.mjs). Nothing these servers do leaves this machine:
//   - a fetch to a production address (the code still falls back to one in a few places — platformThemeVars,
//     /pay, /receipt) is answered by the local stand-in instead, and written down as "redirected";
//   - a fetch to any other outside address is refused and written down as "blocked";
//   - and underneath, every socket to anything but this machine is refused ("blocked-socket").
// The run fails when the log holds a "blocked" line (run.mjs). Never loaded anywhere but the sandbox.
"use strict";
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS preload (node --require): require is the only way in */
const fs = require("fs");
const net = require("net");
const tls = require("tls");

const LOG = process.env.SANDBOX_GUARD_LOG;
const MOCK = process.env.SANDBOX_MOCK_ORIGIN;                    // http://127.0.0.1:<port>
if (!LOG || !MOCK) throw new Error("net-guard: SANDBOX_GUARD_LOG and SANDBOX_MOCK_ORIGIN are required");

const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1", "0.0.0.0", "[::1]"]);
const PRODUCTION = new Set([
    "web-production-68695.up.railway.app", "api.biz-control.com", "biz-control.com", "www.biz-control.com",
    "find.biz-control.com", "bizcontrol-seven.vercel.app",
]);
// the dev tools' own calls (npm's security check, Next's telemetry) — refused too, but written down as "blocked-tooling":
// not the app and not data, so they don't fail the run
const TOOLING = new Set(["registry.npmjs.org", "telemetry.nextjs.org"]);

function write(kind, host, detail) {
    try {
        fs.appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), pid: process.pid, kind, host, detail }) + "\n");
    } catch { /* the log's folder is made by run.mjs */ }
}

// 1) fetch — Next's own server-side requests
const realFetch = globalThis.fetch;
globalThis.fetch = async function guardedFetch(input, init) {
    const href = typeof input === "string" ? input : input instanceof URL ? input.href : input && input.url;
    let url;
    try { url = new URL(href); } catch { return realFetch(input, init); }        // a relative path — Next's own
    if (LOOPBACK.has(url.hostname)) return realFetch(input, init);
    if (PRODUCTION.has(url.hostname)) {
        write("redirected", url.hostname, url.pathname);
        const target = MOCK + url.pathname + url.search;
        if (typeof input === "string" || input instanceof URL) return realFetch(target, init);
        return realFetch(new Request(target, input), init);
    }
    write(TOOLING.has(url.hostname) ? "blocked-tooling" : "blocked", url.hostname, url.pathname);
    throw new Error(`sandbox: an outside request was refused (${url.hostname})`);
};

// 2) every socket — whatever library opens it
function hostOf(args) {
    const a = args[0];
    if (a && typeof a === "object") return a.host || a.hostname || a.servername || (a.path ? "localhost" : "");
    if (typeof a === "number" || /^\d+$/.test(String(a))) return typeof args[1] === "string" ? args[1] : "localhost";
    if (typeof a === "string") return "localhost";                              // a local pipe / socket path
    return "";
}
for (const [mod, name] of [[net, "connect"], [net, "createConnection"], [tls, "connect"]]) {
    const real = mod[name];
    mod[name] = function guardedConnect(...args) {
        const host = String(hostOf(args) || "").replace(/^\[|\]$/g, "");
        if (host && !LOOPBACK.has(host) && host !== "::1") {
            write(TOOLING.has(host) ? "blocked-tooling" : "blocked-socket", host, name);
            throw new Error(`sandbox: an outside connection was refused (${host})`);
        }
        return real.apply(this, args);
    };
}
write("guard-on", "-", `pid ${process.pid}`);
