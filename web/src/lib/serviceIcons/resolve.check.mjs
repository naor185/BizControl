// The services' icons — the engine's checks (npm run test:icons). Runs resolve.ts as is (Node strips the types).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
    resolveServiceIcon as r, resolveCategoryIcon, serviceIconKey, isIconKey, domainOf, libraryCounts, iconWords, ICON_KEYS,
} from "./resolve.ts";

const key = (...a) => r(...a).key;

test("exact — the whole name is a known term", () => {
    assert.deepEqual(r("לק ג'ל"), { key: "nail-polish", how: "exact" });
    assert.deepEqual(r("אימון אישי"), { key: "dumbbell", how: "exact" });
    assert.deepEqual(r("תספורת"), { key: "scissors", how: "exact" });
    assert.deepEqual(r("פירסינג"), { key: "ear", how: "exact" });
});

test("keyword — a known term inside the name", () => {
    assert.deepEqual(r("קעקוע ריאליסטי גדול"), { key: "tattoo", how: "keyword" });     // the brief's own example
    assert.equal(key("לק ג'ל בידיים"), "nail-polish");
    assert.equal(key("הסרת שיער בלייזר — גב"), "laser");
    assert.equal(key("פירסינג באף"), "nose");                                        // the place says more
    assert.equal(key("פירסינג הליקס"), "ear");
    assert.equal(key("פירסינג טבור"), "hoop");
    assert.equal(key("ייעוץ לקעקוע"), "consult");
    assert.equal(key("ביקורת אחרי קעקוע"), "checkup");
    assert.equal(key("אימון קבוצתי"), "users");
    assert.equal(key("צבע שורש"), "hair-color");
    assert.equal(key("עיסוי שוודי 60 דק'"), "massage");
});

test("context — the same word, a different field", () => {
    assert.deepEqual(r("מילוי", "ציפורניים"), { key: "nail-polish", how: "context" });   // the brief's example
    assert.equal(key("מילוי", "אסתטיקה"), "injection");                                 // not the nails icon
    assert.equal(key("צבע", null, "hair"), "hair-color");
    assert.equal(key("צבע", null, "tattoo"), "color-tattoo");
    assert.equal(key("הסרה", null, "laser"), "laser");
    assert.equal(key("הסרה", null, "tattoo"), "tattoo-removal");
    assert.equal(key("אימון", null, "gym"), "dumbbell");
    assert.equal(key("אימון", null, "pilates"), "pilates");
    assert.equal(key("סשן ארוך", null, "tattoo"), "tattoo");
});

test("category, then the business's field, then the plain icon", () => {
    assert.deepEqual(r("דנה", "ציפורניים"), { key: "nail-polish", how: "category" });
    assert.deepEqual(r("חבילת זהב", "טיפולי פנים"), { key: "package", how: "keyword" });   // the name says more
    assert.deepEqual(r("רגיל", null, "gym"), { key: "dumbbell", how: "business" });
    assert.deepEqual(r("רגיל", null, "other"), { key: "general", how: "default" });
    assert.deepEqual(r("זבנג 123"), { key: "general", how: "default" });                 // unknown — never unrelated
    assert.equal(key("מילוי"), "general");                                              // ambiguous, no field — plain
});

test("Hebrew and English, spellings, prefixes and endings", () => {
    assert.equal(key("Gel polish"), "nail-polish");
    assert.equal(key("Personal training"), "dumbbell");
    assert.equal(key("Haircut & beard"), "scissors");
    assert.equal(key("Lash lift"), "eyelash");
    assert.equal(key("Botox"), "injection");
    assert.equal(key("Tattoos"), "tattoo");
    assert.equal(key("לק ג׳ל"), "nail-polish");                 // the Hebrew geresh
    assert.equal(key("קעקועים קטנים"), "tattoo");               // plural
    assert.equal(key("פדיקור ולק"), "pedicure");                // a short word ("לק") counts only as itself
    assert.equal(key("בלייזר"), "laser");                       // a prefix letter
    assert.equal(key("טיפולי פנים"), "face");
});

test("no wrong matches", () => {
    assert.equal(key("טיפול פנים"), "face");                    // "פן" is never inside "פנים"
    assert.equal(key("פן ועיצוב"), "hair-dryer");
    assert.notEqual(key("שיעור שפה"), "hoop");                  // "שפה" is also a language
    assert.equal(key("לק צבעוני"), "nail-polish");
    assert.equal(key("איפור לאירוע"), "makeup");
    assert.equal(key("צילום וידאו"), "video");
    assert.equal(key("toString"), "general");
    assert.equal(isIconKey("toString"), false);
    assert.equal(domainOf("constructor"), null);
});

test("the owner's choice — auto follows a rename, custom and none stay", () => {
    assert.equal(serviceIconKey({ name: "לק ג'ל" }), "nail-polish");
    assert.equal(serviceIconKey({ name: "תספורת" }), "scissors");                     // renamed — a new auto icon
    assert.equal(serviceIconKey({ name: "תספורת", icon_mode: "custom", icon_key: "crown" }), "crown");
    assert.equal(serviceIconKey({ name: "תספורת", icon_mode: "none" }), null);
    assert.equal(serviceIconKey({ name: "תספורת", icon_mode: "custom", icon_key: "gone-icon" }), "scissors");   // an icon no longer here
    assert.equal(serviceIconKey({ name: "מילוי", category: "ציפורניים", icon_mode: "auto" }), "nail-polish");
});

test("a category's icon", () => {
    assert.equal(resolveCategoryIcon("קעקועים"), "tattoo");
    assert.equal(resolveCategoryIcon("פירסינג"), "ear");
    assert.equal(resolveCategoryIcon("ריסים וגבות"), "eyelash");
    assert.equal(resolveCategoryIcon("מבצעים", null, ["nail-polish", "nail-polish", "scissors"]), "nail-polish");   // its services
    assert.equal(resolveCategoryIcon("", "gym", []), "dumbbell");
    assert.equal(resolveCategoryIcon("", "other", []), "general");
});

test("the library — 150 words at least, every word leads to a known icon, fast", () => {
    const c = libraryCounts();
    assert.ok(c.terms >= 150, `${c.terms} terms`);
    assert.ok(ICON_KEYS.length >= 80, `${ICON_KEYS.length} icons`);
    for (const k of ICON_KEYS) assert.ok(isIconKey(k));
    assert.ok(iconWords("nail-polish").includes("לק ג'ל"));
    const t0 = performance.now();
    for (let i = 0; i < 2000; i++) r(`שירות מספר ${i} עם מילים`, "קטגוריה", "tattoo");
    const ms = performance.now() - t0;
    assert.ok(ms < 1500, `${Math.round(ms)}ms for 2000`);
    console.log(`library: ${c.icons} icons, ${c.terms} terms, ${c.contextWords} context words, ${c.fieldWords} field words; 2000 names in ${Math.round(ms)}ms`);
});
