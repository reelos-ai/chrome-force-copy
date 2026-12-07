// Run with: ego-browser nodejs -e 'await import("file:///absolute/path/to/tests/browser-check.mjs")'
// Serve the extension directory on http://127.0.0.1:8765 first.
const assert = (await import("node:assert/strict")).default;
const { pageAction, relaxPageEvents } = await import("../page.js");
const { UNLOCK_CSS } = await import("../extension.js");
const task = await taskSpace("force-copy-article-20261207");
const page = task.page("p1");
console.log({ spaceId: task.spaceId });
await page.goto("http://127.0.0.1:8765/tests/fixture.html");
const { frameTree } = await page.cdp("Page.getFrameTree");
const { executionContextId } = await page.cdp("Page.createIsolatedWorld", {
  frameId: frameTree.frame.id, worldName: "force-copy-regression"
});
async function isolated(expression) {
  const response = await page.cdp("Runtime.evaluate", {
    contextId: executionContextId, expression, returnByValue: true, awaitPromise: true
  });
  if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails));
  return response.result.value;
}
const evaluateAction = (action) => isolated(`(${pageAction.toString()})(${JSON.stringify(action)})`);

assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById("locked")).userSelect), "none");
assert.equal(await page.evaluate(() => {
  const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
  document.getElementById("sample").dispatchEvent(event);
  return event.defaultPrevented;
}), true);

await page.evaluate(`(${relaxPageEvents.toString()})(true)`);
assert.equal((await evaluateAction("enable")).enabled, true);
assert.equal((await evaluateAction("enable")).enabled, true);
// The browser harness cannot load extensions. Emulate the USER-origin CSS effect
// on the deliberately hostile inline-important fixture; API tests verify USER.
await page.evaluate((css) => {
  const style = document.createElement("style");
  style.id = "regression-css";
  style.textContent = css;
  document.head.append(style);
  document.getElementById("locked").style.setProperty("user-select", "text", "important");
}, UNLOCK_CSS);
assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById("locked")).userSelect), "text");

const sample = await page.evaluate(() => {
  const node = document.getElementById("sample");
  const range = document.createRange();
  range.selectNodeContents(node);
  getSelection().removeAllRanges();
  getSelection().addRange(range);
  return node.textContent;
});
assert.equal((await evaluateAction("selection")).text, sample);
const copy = await page.evaluate(() => {
  const clipboardData = new DataTransfer();
  const event = new ClipboardEvent("copy", { bubbles: true, cancelable: true, clipboardData });
  document.getElementById("sample").dispatchEvent(event);
  return { text: clipboardData.getData("text/plain"), html: clipboardData.getData("text/html"), canceled: event.defaultPrevented };
});
assert.equal(copy.text, sample);
assert.ok(copy.html.includes(sample));
assert.equal(copy.canceled, true);
assert.equal(await page.evaluate(() => {
  const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
  document.getElementById("sample").dispatchEvent(event);
  return event.defaultPrevented;
}), false);
assert.equal(await page.evaluate(() => {
  const event = new KeyboardEvent("keydown", { key: "c", ctrlKey: true, bubbles: true, cancelable: true });
  document.getElementById("sample").dispatchEvent(event);
  return event.defaultPrevented;
}), false);

// A selection may start and end inside the same text node: ancestor styles
// still have to survive even though Range.cloneContents() only yields text.
const inheritedSelection = await page.evaluate(() => {
  const node = document.getElementById("inherited").firstChild;
  const range = document.createRange();
  range.setStart(node, 2);
  range.setEnd(node, 7);
  getSelection().removeAllRanges();
  getSelection().addRange(range);
  return String(getSelection());
});
const inherited = await evaluateAction("selection");
assert.equal(inherited.text, inheritedSelection);
const inheritedMarkup = await page.evaluate((html) => {
  const root = new DOMParser().parseFromString(html, "text/html");
  return {
    text: root.body.textContent,
    colors: [...root.querySelectorAll("[style]")].map((node) => node.style.color),
    fonts: [...root.querySelectorAll("[style]")].map((node) => node.style.fontFamily)
  };
}, inherited.html);
assert.equal(inheritedMarkup.text, inheritedSelection);
assert.ok(inheritedMarkup.colors.includes("rgb(31, 77, 121)"));
assert.ok(inheritedMarkup.fonts.some((font) => font.includes("Georgia")));

// Cross-sibling partial selections must retain only selected characters,
// along with each sibling's distinct formatting.
const partialSelection = await page.evaluate(() => {
  const node = document.getElementById("partial");
  const range = document.createRange();
  range.setStart(node.querySelector("span").firstChild, 2);
  range.setEnd(node.querySelector("em").firstChild, 2);
  getSelection().removeAllRanges();
  getSelection().addRange(range);
  return String(getSelection());
});
const partial = await evaluateAction("selection");
assert.equal(partial.text, partialSelection);
const partialMarkup = await page.evaluate((html) => {
  const root = new DOMParser().parseFromString(html, "text/html");
  return { text: root.body.textContent, emphasis: root.querySelector("em")?.textContent,
    highlights: [...root.querySelectorAll("[style]")].filter((node) =>
      node.style.color === "rgb(180, 60, 20)" && node.style.backgroundColor === "rgb(255, 244, 170)"
    ).map((node) => ({ text: node.textContent, weight: node.style.fontWeight })) };
}, partial.html);
assert.equal(partialMarkup.text, partialSelection);
assert.equal(partialMarkup.emphasis, "斜体");
assert.ok(partialMarkup.highlights.some((node) => node.text === "文字与颜色" && node.weight === "700"));

const richOriginal = await page.evaluate(() => {
  const node = document.getElementById("rich");
  const range = document.createRange();
  range.selectNodeContents(node);
  getSelection().removeAllRanges();
  getSelection().addRange(range);
  return node.outerHTML;
});
const rich = await evaluateAction("selection");
assert.ok(rich.text.includes("保留标题格式"));
const richMarkup = await page.evaluate((html) => {
  const root = new DOMParser().parseFromString(html, "text/html");
  return {
    heading: root.querySelector("h2")?.textContent,
    headingColor: root.querySelector("h2")?.style.color,
    headingSize: root.querySelector("h2")?.style.fontSize,
    listStart: root.querySelector("ol")?.getAttribute("start"),
    listItems: [...root.querySelectorAll("li")].map((node) => node.textContent),
    cell: root.querySelector("td")?.textContent,
    border: root.querySelector("td")?.style.borderTopWidth,
    quote: root.querySelector("blockquote")?.textContent,
    hrefs: [...root.querySelectorAll("a")].map((node) => node.getAttribute("href")),
    imageSrc: root.querySelector("img")?.getAttribute("src"),
    activeElements: root.querySelectorAll("script, iframe, input, textarea, style").length,
    eventAttributes: [...root.querySelectorAll("*")].flatMap((node) => [...node.attributes])
      .filter((attr) => /^on/i.test(attr.name)).map((attr) => attr.name),
    text: root.body.textContent
  };
}, rich.html);
assert.equal(richMarkup.heading, "保留标题格式");
assert.equal(richMarkup.headingColor, "rgb(148, 36, 54)");
assert.equal(richMarkup.headingSize, "28px");
assert.equal(richMarkup.listStart, "3");
assert.deepEqual(richMarkup.listItems, ["第三项", "第四项"]);
assert.equal(richMarkup.cell, "富文本");
assert.equal(richMarkup.border, "2px");
assert.equal(richMarkup.quote, "保留引用格式");
assert.ok(richMarkup.hrefs.includes("http://127.0.0.1:8765/README.md#usage"));
assert.ok(!richMarkup.hrefs.some((href) => href?.startsWith("javascript:")));
assert.equal(richMarkup.imageSrc, "http://127.0.0.1:8765/icons/icon32.png");
assert.equal(richMarkup.activeElements, 0);
assert.deepEqual(richMarkup.eventAttributes, []);
assert.ok(richMarkup.text.includes("折叠区可见标题"));
for (const secret of ["hidden-copy-secret", "hidden-attribute-secret", "rich-password-secret", "script-copy-secret", "collapsed-secret", "collapsed-extra-summary-secret"]) {
  assert.ok(!rich.html.includes(secret), `HTML must omit ${secret}`);
}
assert.equal(await page.evaluate(() => document.getElementById("rich").outerHTML), richOriginal);

const richCopy = await page.evaluate(() => {
  const clipboardData = new DataTransfer();
  document.getElementById("rich").dispatchEvent(new ClipboardEvent("copy", { clipboardData, bubbles: true, cancelable: true }));
  return { text: clipboardData.getData("text/plain"), html: clipboardData.getData("text/html") };
});
assert.equal(richCopy.text, rich.text);
assert.equal(richCopy.html, rich.html);

// Copying only a later list item must keep its original displayed number.
for (const reversed of [false, true]) {
  await page.evaluate((reverse) => {
    const list = document.querySelector("#rich ol");
    list.toggleAttribute("reversed", reverse);
    const range = document.createRange();
    range.selectNodeContents(list.children[1]);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
  }, reversed);
  const listSelection = await evaluateAction("selection");
  const listMarkup = await page.evaluate((html) => {
    const root = new DOMParser().parseFromString(html, "text/html");
    const list = root.querySelector("ol");
    return { start: list?.getAttribute("start"), reversed: list?.hasAttribute("reversed"),
      items: [...root.querySelectorAll("li")].map((item) => item.textContent) };
  }, listSelection.html);
  assert.equal(listMarkup.start, reversed ? "2" : "4");
  assert.equal(listMarkup.reversed, reversed);
  assert.deepEqual(listMarkup.items, ["第四项"]);
}
await page.evaluate(() => document.querySelector("#rich ol").removeAttribute("reversed"));

// A range touching the previous item's end must not count that empty boundary
// as a copied item or reset the next item's numbering.
await page.evaluate(() => {
  const items = document.querySelectorAll("#rich ol li");
  const first = items[0].firstChild;
  const second = items[1].firstChild;
  const range = document.createRange();
  range.setStart(first, first.length);
  range.setEnd(second, second.length);
  getSelection().removeAllRanges();
  getSelection().addRange(range);
});
const listBoundary = await evaluateAction("selection");
assert.deepEqual(await page.evaluate((html) => {
  const root = new DOMParser().parseFromString(html, "text/html");
  return { start: root.querySelector("ol")?.getAttribute("start"),
    items: [...root.querySelectorAll("li")].map((item) => item.textContent) };
}, listBoundary.html), { start: "4", items: ["第四项"] });

// Programmatic DOM ranges can reach collapsed content; extraction should still
// honor the visible state, just as whole-page copying does.
await page.evaluate(() => {
  const range = document.createRange();
  range.selectNodeContents(document.getElementById("collapsed-body"));
  getSelection().removeAllRanges();
  getSelection().addRange(range);
});
const collapsedSelection = await evaluateAction("selection");
assert.equal(collapsedSelection.text, "");
assert.equal(collapsedSelection.html, "");

await page.evaluate(() => {
  const range = document.createRange();
  range.selectNode(document.getElementById("rich-image"));
  getSelection().removeAllRanges();
  getSelection().addRange(range);
});
const imageOnly = await evaluateAction("selection");
assert.equal(imageOnly.text, "");
assert.ok(imageOnly.html.includes("<img"));

assert.deepEqual(await page.evaluate(() => {
  const editor = document.getElementById("rich-paste");
  editor.innerHTML = "<strong>编辑器自己的格式</strong>";
  editor.focus();
  const range = document.createRange();
  range.selectNodeContents(editor);
  getSelection().removeAllRanges();
  getSelection().addRange(range);
  editor.addEventListener("copy", (event) => {
    event.clipboardData.setData("text/plain", "rich-editor-handled");
    event.clipboardData.setData("text/html", "<em>rich-editor-handled</em>");
    event.preventDefault();
  }, { once: true });
  const clipboardData = new DataTransfer();
  editor.dispatchEvent(new ClipboardEvent("copy", { clipboardData, bubbles: true, cancelable: true }));
  const result = { text: clipboardData.getData("text/plain"), html: clipboardData.getData("text/html") };
  editor.innerHTML = "";
  return result;
}), { text: "rich-editor-handled", html: "<em>rich-editor-handled</em>" });

await page.evaluate(() => {
  const editor = document.getElementById("editor");
  editor.focus();
  editor.setSelectionRange(0, 3);
});
const editorSelection = await evaluateAction("selection");
assert.equal(editorSelection.text, "编辑器");
assert.equal(editorSelection.html, "");
assert.equal(await page.evaluate(() => {
  const editor = document.getElementById("editor");
  editor.addEventListener("copy", (event) => {
    event.clipboardData.setData("text/plain", "editor-handled");
    event.preventDefault();
  }, { once: true });
  const clipboardData = new DataTransfer();
  editor.dispatchEvent(new ClipboardEvent("copy", { clipboardData, bubbles: true, cancelable: true }));
  return clipboardData.getData("text/plain");
}), "editor-handled");
await page.evaluate(() => document.getElementById("password").focus());
const passwordSelection = await evaluateAction("selection");
assert.equal(passwordSelection.text, "");
assert.equal(passwordSelection.html, "");
const whole = await evaluateAction("page");
assert.ok(whole.text.includes(sample));
assert.ok(!whole.text.includes("fixture-only-secret"));
assert.ok(whole.html.includes("<table"));
assert.ok(whole.html.includes("折叠区可见标题"));
for (const secret of ["fixture-only-secret", "hidden-copy-secret", "hidden-attribute-secret", "rich-password-secret", "script-copy-secret", "collapsed-secret", "collapsed-extra-summary-secret"]) {
  assert.ok(!whole.html.includes(secret), `whole-page HTML must omit ${secret}`);
}

await evaluateAction("disable");
await page.evaluate(`(${relaxPageEvents.toString()})(false)`);
await page.evaluate(() => {
  document.getElementById("locked").style.removeProperty("user-select");
  document.getElementById("regression-css").remove();
});
assert.equal((await evaluateAction("status")).enabled, false);
assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById("locked")).userSelect), "none");
assert.equal(await page.evaluate(() => {
  const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
  document.getElementById("sample").dispatchEvent(event);
  return event.defaultPrevented;
}), true);

console.log("PASS: rich selection, partial ranges, inherited CSS, headings, lists, tables, links, images, sanitization, DOM preservation, copy tampering, right-click, shortcut, editor, password, whole-page, idempotency, restore");
console.log(await page.snapshot());
// The caller owns this space and calls finish({ keep: [] }) after any additional
// popup/real-clipboard integration checks, so all checks use one TaskSpace.
