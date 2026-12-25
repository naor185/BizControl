// The readable-colour rules (contrast.ts): node --test src/lib/design/contrast.check.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { AA, INK, contrast, onColor, readableOn, rgb } from "./contrast.ts";

test("the chosen brand (Deep Green #176B60) takes white text and is itself readable as text", () => {
    assert.equal(onColor("#176B60"), "#ffffff");
    assert.ok(contrast("#ffffff", "#176B60") >= AA);
    assert.equal(readableOn("#176B60"), "#176b60");
});

test("a light brand (today's #62CFE4) takes dark text, and a deeper shade of it for words", () => {
    assert.equal(onColor("#62cfe4"), INK);
    const text = readableOn("#62cfe4");
    assert.notEqual(text, "#62cfe4");
    assert.ok(contrast(text, "#ffffff") >= AA, `${text} on white`);
});

test("every colour the superadmin could pick ends readable — both ways", () => {
    for (let i = 0; i < 400; i++) {
        const c = "#" + Math.floor((i * 2654435761) % 0xffffff).toString(16).padStart(6, "0");
        const best = Math.max(contrast("#ffffff", c), contrast(INK, c));
        assert.ok(contrast(onColor(c), c) >= AA || contrast(onColor(c), c) === best, `text on ${c}`);
        assert.ok(contrast(readableOn(c), "#ffffff") >= AA, `${c} as text`);
    }
});

test("not a colour → the ink, never a crash", () => {
    assert.equal(rgb("blue"), null);
    assert.equal(readableOn("var(--x)"), INK);
    assert.equal(rgb("#1a6")?.join(","), "17,170,102");
});
