// Run with ego-browser after browser-check.mjs, using the same test server/space.
// Chrome injection is emulated for the popup; OS clipboard writes and pastes are real.
const assert = (await import("node:assert/strict")).default;
const { pageAction, relaxPageEvents } = await import("../page.js");
const task = await taskSpace("force-copy-article-20261207");
const page = task.page("p1");
console.log({ spaceId: task.spaceId });
await page.goto("http://127.0.0.1:8765/tests/fixture.html");
const { frameTree } = await page.cdp("Page.getFrameTree");
const { executionContextId } = await page.cdp("Page.createIsolatedWorld", {
  frameId: frameTree.frame.id, worldName: "force-copy-clipboard-regression"
});
async function isolated(action) {
  const response = await page.cdp("Runtime.evaluate", {
    contextId: executionContextId,
    expression: `(${pageAction.toString()})(${JSON.stringify(action)})`,
    returnByValue: true
  });
  if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails));
  return response.result.value;
}
await page.evaluate(`(${relaxPageEvents.toString()})(true)`);
await isolated("enable");
await page.evaluate(() => {
  const range = document.createRange();
  range.selectNodeContents(document.getElementById("partial"));
  getSelection().removeAllRanges();
  getSelection().addRange(range);
  document.getElementById("rich-paste").addEventListener("paste", (event) => {
    window.lastFixturePaste = {
      types: [...event.clipboardData.types],
      text: event.clipboardData.getData("text/plain"),
      html: event.clipboardData.getData("text/html")
    };
  });
});
const content = await isolated("selection");
console.log(await page.snapshot());
await page.keyboard.press("ControlOrMeta+C");
await page.focus("#rich-paste");
await page.keyboard.press("ControlOrMeta+V");
await page.waitForFunction(() => document.getElementById("rich-paste").textContent.includes("强调文字与颜色"));
const native = await page.evaluate(() => ({
  paste: window.lastFixturePaste,
  highlighted: [...document.getElementById("rich-paste").querySelectorAll("*")].some((element) =>
    element.textContent === "强调文字与颜色" && getComputedStyle(element).color === "rgb(180, 60, 20)")
}));
assert.equal(native.paste.text, content.text);
assert.ok(native.paste.types.includes("text/plain"));
assert.ok(native.paste.types.includes("text/html"));
assert.ok(native.highlighted);
await page.focus("#paste");
await page.keyboard.press("ControlOrMeta+V");
assert.equal(await page.evaluate(() => document.getElementById("paste").value), content.text);

// Open the real popup module with only Chrome's tab/injection APIs stubbed.
// This exercises the real ClipboardItem -> navigator.clipboard.write -> paste path.
const popup = await task.newPage();
await popup.cdp("Page.addScriptToEvaluateOnNewDocument", {
  source: `globalThis.chrome = {
    tabs: { query: async () => [{id: 1, url: "http://127.0.0.1:8765/tests/fixture.html"}] },
    scripting: { executeScript: async ({args}) => [{frameId: 0, result:
      args[0] === "status" ? {enabled: true} : ${JSON.stringify(content)}}] }
  };`
});
await popup.goto("http://127.0.0.1:8765/popup.html");
console.log(await popup.snapshot());
await popup.click("#selection");
await popup.waitForFunction(() => document.getElementById("status").textContent.startsWith("已复制富文本"));
await page.evaluate(() => { document.getElementById("rich-paste").innerHTML = ""; });
await page.focus("#rich-paste");
await page.keyboard.press("ControlOrMeta+V");
await page.waitForFunction(() => document.getElementById("rich-paste").textContent.includes("强调文字与颜色"));
assert.ok(await page.evaluate(() => window.lastFixturePaste.types.includes("text/html")));
assert.ok(await page.evaluate(() => [...document.getElementById("rich-paste").querySelectorAll("*")].some((element) =>
  element.textContent === "强调文字与颜色" && getComputedStyle(element).color === "rgb(180, 60, 20)")));

await popup.click("#rich-copy");
await popup.click("#selection");
await popup.waitForFunction(() => document.getElementById("status").textContent.startsWith("已复制纯文本"));
await page.evaluate(() => { document.getElementById("rich-paste").innerHTML = ""; });
await page.focus("#rich-paste");
await page.keyboard.press("ControlOrMeta+V");
await page.waitForFunction(() => document.getElementById("rich-paste").textContent.includes("强调文字与颜色"));
assert.equal(await page.evaluate(() => window.lastFixturePaste.html), "");
assert.equal(await page.evaluate(() => window.lastFixturePaste.text), content.text);

console.log("PASS: native rich copy/paste, text-only paste, popup rich clipboard write/paste, popup pure-text toggle");
console.log(await popup.snapshot());
// The caller finishes this shared TaskSpace after all checks are complete.
