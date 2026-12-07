import assert from "node:assert/strict";
import { test } from "node:test";
import { setEnabled, readText, readContent, getStatus, getRegionStatus, startRegionPicker, UNLOCK_CSS } from "../extension.js";

test("all-frame permission denial falls back to the main frame", async () => {
  const calls = [];
  globalThis.chrome = { scripting: {
    executeScript: async (options) => {
      calls.push(options);
      if (options.target.allFrames) throw new Error("Cannot access cross-origin frame");
      return [{ frameId: 0, result: { enabled: true } }];
    }
  } };
  assert.equal(await getStatus(7), true);
  assert.deepEqual(calls.map((call) => call.target), [{ tabId: 7, allFrames: true }, { tabId: 7 }]);
});

test("enable uses both worlds and USER CSS; disable removes the same CSS", async () => {
  const calls = [];
  globalThis.chrome = { scripting: Object.fromEntries(
    ["executeScript", "insertCSS", "removeCSS"].map((method) => [method, async (options) => {
      calls.push({ method, ...options });
      return [{ frameId: 0, result: {} }];
    }])
  ) };
  await setEnabled(7, true);
  await setEnabled(7, false);
  assert.deepEqual(calls.filter((call) => call.method === "executeScript").map((call) => [call.world || "ISOLATED", call.args[0]]),
    [["MAIN", true], ["ISOLATED", "enable"], ["MAIN", false], ["ISOLATED", "disable"]]);
  const styles = calls.filter((call) => call.method !== "executeScript");
  assert.deepEqual(styles.map((call) => call.method), ["removeCSS", "insertCSS", "removeCSS"]);
  assert.ok(styles.every((call) => call.origin === "USER" && call.css === UNLOCK_CSS));
});

test("copy selected text prefers the focused frame", async () => {
  globalThis.chrome = { scripting: { executeScript: async () => [
    { frameId: 0, result: { text: "old selection", focused: false } },
    { frameId: 3, result: { text: "正在选中的文本", focused: true } }
  ] } };
  assert.equal(await readText(7, "selection"), "正在选中的文本");
});

test("whole-page copy deduplicates frame text already present in the top page", async () => {
  globalThis.chrome = { scripting: { executeScript: async () => [
    { frameId: 0, result: { text: "正文\n已存在" } },
    { frameId: 3, result: { text: "已存在" } },
    { frameId: 4, result: { text: "补充内容" } },
    { frameId: 5, result: { text: "补充内容" } }
  ] } };
  assert.equal(await readText(7, "page"), "正文\n已存在\n\n补充内容");
});

test("protected top pages propagate errors instead of reporting success", async () => {
  globalThis.chrome = { scripting: { executeScript: async () => { throw new Error("Cannot access chrome: page"); } } };
  await assert.rejects(() => getStatus(7), /Cannot access/);
});

test("rich selection keeps the HTML and text from the same focused frame", async () => {
  globalThis.chrome = { scripting: { executeScript: async () => [
    { frameId: 0, result: { text: "old", html: "<b>old</b>", focused: false } },
    { frameId: 3, result: { text: "current", html: "<em>current</em>", focused: true } }
  ] } };
  assert.deepEqual(await readContent(7, "selection"), { text: "current", html: "<em>current</em>" });
});

test("an image-only selection is retained even without plain text", async () => {
  const html = '<img src="https://example.com/image.png" alt="">';
  globalThis.chrome = { scripting: { executeScript: async () => [
    { frameId: 0, result: { text: "old", html: "<b>old</b>", focused: false } },
    { frameId: 3, result: { text: "", html, focused: true } }
  ] } };
  assert.deepEqual(await readContent(7, "selection"), { text: "", html });
});

test("whole-page rich content preserves frame markup and escapes plain-only frame fallback", async () => {
  globalThis.chrome = { scripting: { executeScript: async () => [
    { frameId: 0, result: { text: "Main", html: "<h2>Main</h2>" } },
    { frameId: 3, result: { text: "More", html: "<strong>More</strong>" } },
    { frameId: 4, result: { text: "<tag> & line\nnext", html: "" } },
    { frameId: 5, result: { text: "More", html: "<strong>More</strong>" } }
  ] } };
  const content = await readContent(7, "page");
  assert.equal(content.text, "Main\n\nMore\n\n<tag> & line\nnext");
  assert.ok(content.html.includes("<h2>Main</h2>"));
  assert.equal(content.html.match(/<strong>More<\/strong>/g)?.length, 1);
  assert.ok(content.html.includes("&lt;tag&gt; &amp; line"));
  assert.ok(!content.html.includes("<tag>"));
  assert.match(content.html, /line(?:\n|<br\s*\/?\s*>)next/);
});

test("empty selection and missing injection results return empty representations", async () => {
  globalThis.chrome = { scripting: { executeScript: async () => [
    { frameId: 0, result: { text: "", html: "" } },
    { frameId: 3 }
  ] } };
  assert.deepEqual(await readContent(7, "selection"), { text: "", html: "" });
});

test("article copy chooses one strongest frame without merging navigation frames", async () => {
  globalThis.chrome = { scripting: { executeScript: async () => [
    { frameId: 0, result: { text: "Top navigation", html: "<nav>Top navigation</nav>", score: 20, focused: true } },
    { frameId: 3, result: { text: "Actual article", html: "<article>Actual article</article>", score: 300 } },
    { frameId: 4, result: { text: "Advertisement", html: "<div>Advertisement</div>", score: 5 } }
  ] } };
  assert.deepEqual(await readContent(7, "article"), { text: "Actual article", html: "<article>Actual article</article>" });
  assert.equal(await readText(7, "article"), "Actual article");
});

test("equally scored articles prefer the top frame regardless of result order", async () => {
  globalThis.chrome = { scripting: { executeScript: async () => [
    { frameId: 3, result: { text: "Nested", html: "<p>Nested</p>", score: 100, focused: true } },
    { frameId: 0, result: { text: "Main", html: "<p>Main</p>", score: 100 } }
  ] } };
  assert.deepEqual(await readContent(7, "article"), { text: "Main", html: "<p>Main</p>" });
});

test("no article candidate returns empty content instead of falling back to page copy", async () => {
  const calls = [];
  globalThis.chrome = { scripting: { executeScript: async (options) => {
    calls.push(options.args[0]);
    return [{ frameId: 0, result: { text: "", html: "", score: 0 } }];
  } } };
  assert.deepEqual(await readContent(7, "article"), { text: "", html: "" });
  assert.deepEqual(calls, ["article"]);
});

test("region copy reads only the top frame", async () => {
  const targets = [];
  globalThis.chrome = { scripting: { executeScript: async (options) => {
    targets.push(options.target);
    return [{ frameId: 0, result: { text: "Selected region", html: "<div>Selected region</div>" } }];
  } } };
  assert.deepEqual(await readContent(7, "region"), { text: "Selected region", html: "<div>Selected region</div>" });
  assert.equal(await readText(7, "region"), "Selected region");
  assert.deepEqual(targets, [{ tabId: 7 }, { tabId: 7 }]);
});

test("region picker and status run only in the main frame", async () => {
  const calls = [];
  globalThis.chrome = { scripting: { executeScript: async (options) => {
    calls.push(options);
    return [{ frameId: 0, result: options.args[0] === "start" ? { picking: true } : { selected: true } }];
  } } };
  assert.deepEqual(await startRegionPicker(7), { picking: true });
  assert.equal(await getRegionStatus(7), true);
  assert.deepEqual(calls.map((call) => call.target), [{ tabId: 7 }, { tabId: 7 }]);
  assert.deepEqual(calls.map((call) => call.args[0]), ["start", "status"]);
});
