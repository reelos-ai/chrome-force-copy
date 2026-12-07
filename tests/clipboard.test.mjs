import assert from "node:assert/strict";
import { test } from "node:test";
import { writeClipboard } from "../clipboard.js";

class ClipboardItemStub {
  constructor(data) { this.data = data; }
}

const content = { text: "原文 <格式>", html: '<p style="color:red">原文 &lt;格式&gt;</p>' };

test("rich copy writes matching HTML and plain text in one clipboard item", async () => {
  let written;
  const result = await writeClipboard(content, {
    ClipboardItemClass: ClipboardItemStub,
    clipboard: {
      write: async (items) => { written = items; },
      writeText: async () => assert.fail("successful rich copy must not overwrite the item with plain text")
    }
  });
  assert.deepEqual(result, { format: "html", degraded: false });
  assert.equal(written.length, 1);
  for (const [type, value] of [["text/plain", content.text], ["text/html", content.html]]) {
    assert.equal(written[0].data[type].type, type);
    assert.equal(await written[0].data[type].text(), value);
  }
});

test("plain-text preference writes only text even when HTML is available", async () => {
  let text;
  const result = await writeClipboard(content, {
    rich: false,
    clipboard: {
      write: async () => assert.fail("plain mode must not write HTML"),
      writeText: async (value) => { text = value; }
    }
  });
  assert.equal(text, content.text);
  assert.deepEqual(result, { format: "text", degraded: false });
});

test("plain input selections do not report format loss", async () => {
  let text;
  const result = await writeClipboard({ text: "输入框内容", html: "" }, {
    clipboard: { writeText: async (value) => { text = value; } }
  });
  assert.equal(text, "输入框内容");
  assert.deepEqual(result, { format: "text", degraded: false });
});

test("HTML rejection falls back to text and reports lost formatting", async () => {
  const calls = [];
  const result = await writeClipboard(content, {
    ClipboardItemClass: ClipboardItemStub,
    clipboard: {
      write: async () => { calls.push("html"); throw new Error("HTML write denied"); },
      writeText: async (text) => { calls.push(text); }
    }
  });
  assert.deepEqual(calls, ["html", content.text]);
  assert.deepEqual(result, { format: "text", degraded: true });
});

test("missing rich clipboard support also falls back to plain text", async () => {
  let text;
  const result = await writeClipboard(content, {
    ClipboardItemClass: undefined,
    clipboard: { writeText: async (value) => { text = value; } }
  });
  assert.equal(text, content.text);
  assert.deepEqual(result, { format: "text", degraded: true });
});

test("failure of both formats propagates so the popup can offer manual copy", async () => {
  await assert.rejects(() => writeClipboard(content, {
    ClipboardItemClass: ClipboardItemStub,
    clipboard: {
      write: async () => { throw new Error("HTML write denied"); },
      writeText: async () => { throw new Error("clipboard unavailable"); }
    }
  }), /clipboard unavailable/);
});

test("image-only HTML failure does not replace the clipboard with empty text", async () => {
  await assert.rejects(() => writeClipboard({ text: "", html: '<img src="https://example.com/image.png">' }, {
    ClipboardItemClass: ClipboardItemStub,
    clipboard: {
      write: async () => { throw new Error("HTML write denied"); },
      writeText: async () => assert.fail("must not write empty fallback")
    }
  }), /HTML write denied/);
});
