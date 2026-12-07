// Run inside ego-browser with the extension served at http://127.0.0.1:8765.
// Reuses the article regression space; the top-level runner closes it.
const assert = (await import("node:assert/strict")).default;
const { regionPicker } = await import("../picker.js");
const task = await taskSpace("force-copy-article-20261207");
const page = task.page("p1");
await page.goto("http://127.0.0.1:8765/tests/fixture.html");
const { frameTree } = await page.cdp("Page.getFrameTree");
const { executionContextId } = await page.cdp("Page.createIsolatedWorld", {
  frameId: frameTree.frame.id, worldName: "force-copy-picker-regression"
});
async function isolated(expression) {
  const response = await page.cdp("Runtime.evaluate", {
    contextId: executionContextId, expression, returnByValue: true
  });
  if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails));
  return response.result.value;
}
const pick = (action) => isolated(`(${regionPicker.toString()})(${JSON.stringify(action)})`);
const selectedId = () => isolated("globalThis.__forceCopyRegionV1?.element.id || null");
async function hover(selector) {
  await page.evaluate((selector) => document.querySelector(selector).dispatchEvent(
    new PointerEvent("pointermove", { bubbles: true, composed: true, pointerType: "mouse" })
  ), selector);
}
async function click(selector) {
  return page.evaluate((selector) => {
    const event = new MouseEvent("click", { bubbles: true, composed: true, cancelable: true, button: 0 });
    document.querySelector(selector).dispatchEvent(event);
    return event.defaultPrevented;
  }, selector);
}
async function key(key) {
  return page.evaluate((key) => {
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
    document.body.dispatchEvent(event);
    return event.defaultPrevented;
  }, key);
}

assert.deepEqual(await pick("status"), { selected: false });
const original = await page.evaluate(() => document.body.innerHTML);
assert.deepEqual(await pick("start"), { picking: true, selected: false });
assert.equal(await page.evaluate(() => document.querySelectorAll("[data-force-copy-ui]").length), 1);
await hover("#partial .highlight");
assert.equal(await key("ArrowUp"), true);
assert.equal(await key("ArrowDown"), true);
assert.equal(await click("#partial .highlight"), true);
assert.equal(await selectedId(), "partial");
assert.deepEqual(await pick("status"), { selected: true });
assert.equal(await page.evaluate(() => Boolean(window.fixtureClicked)), false);
assert.equal(await page.evaluate(() => document.body.innerHTML), original);

// A larger container selected with ArrowUp must survive the confirming click.
await pick("start");
await hover("#partial .highlight");
await key("ArrowUp");
await click("#partial .highlight");
assert.equal(await selectedId(), "rich");

// Scrolling/resizing and moving across descendants must not undo expansion.
await pick("start");
await hover("#partial .highlight");
await key("ArrowUp");
await page.evaluate(() => {
  window.scrollBy(0, 40);
  window.dispatchEvent(new Event("resize"));
});
await hover("#inherited");
await click("#inherited");
assert.equal(await selectedId(), "rich");

// Exercise actual pointer-down/up/click dispatch. The link must not navigate,
// and canceling pointer defaults must still allow confirmation by native click.
await pick("start");
console.log(await page.snapshot());
await page.hover("#rich a[href='../README.md#usage']");
await page.keyboard.press("ArrowUp");
await page.click("#rich a[href='../README.md#usage']");
assert.equal(await selectedId(), "rich");
assert.equal(await page.url(), "http://127.0.0.1:8765/tests/fixture.html");

// Escape removes picker UI/listeners while preserving the previous selection.
await pick("start");
await hover("#sample");
assert.equal(await key("Escape"), true);
assert.equal(await selectedId(), "rich");
assert.equal(await page.evaluate(() => document.querySelectorAll("[data-force-copy-ui]").length), 0);
assert.equal(await key("ArrowUp"), false);

// Starting twice replaces the previous picker instead of stacking handlers/UI.
await pick("start");
await pick("start");
assert.equal(await page.evaluate(() => document.querySelectorAll("[data-force-copy-ui]").length), 1);
assert.deepEqual(await pick("cancel"), { selected: true, picking: false });
assert.equal(await page.evaluate(() => document.querySelectorAll("[data-force-copy-ui]").length), 0);

// Clear and DOM removal invalidate the stored DOM reference.
assert.deepEqual(await pick("clear"), { selected: false });
assert.equal(await selectedId(), null);
await pick("start");
await hover("#partial");
await click("#partial");
await page.evaluate(() => document.getElementById("partial").remove());
assert.deepEqual(await pick("status"), { selected: false });
await pick("clear");

// isConnected alone is insufficient after adopting a node into a new document.
await pick("start");
await hover("#inherited");
await click("#inherited");
await page.evaluate(() => {
  const other = document.implementation.createHTMLDocument("other");
  other.body.append(document.getElementById("inherited"));
});
assert.deepEqual(await pick("status"), { selected: false });
await pick("clear");

// Same-document route changes also make a previous selection stale.
await pick("start");
await hover("#sample");
await click("#sample");
await page.evaluate(() => history.pushState({}, "", "#different-article"));
assert.deepEqual(await pick("status"), { selected: false });
await pick("clear");
console.log("PASS: manual region hover, expand/shrink, scroll/resize stability, native link click without navigation, Escape/cancel, repeated start, clear, detached/adopted/stale selections");
