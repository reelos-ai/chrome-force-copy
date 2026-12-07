// Run in ego-browser with this extension served at http://127.0.0.1:8765.
// This script leaves the shared TaskSpace open for the caller's remaining tests.
const assert = (await import("node:assert/strict")).default;
const { pageAction } = await import("../page.js");
const task = await taskSpace("force-copy-article-20261207");
const page = task.page("p1");
console.log({ spaceId: task.spaceId });
await page.goto("http://127.0.0.1:8765/tests/article-fixture.html");
const { frameTree } = await page.cdp("Page.getFrameTree");
const { executionContextId } = await page.cdp("Page.createIsolatedWorld", {
  frameId: frameTree.frame.id, worldName: "force-copy-article-regression"
});
async function isolated(expression) {
  const response = await page.cdp("Runtime.evaluate", {
    contextId: executionContextId, expression, returnByValue: true, awaitPromise: true
  });
  if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails));
  return response.result.value;
}
const evaluateAction = (action, includeHTML = true) => isolated(
  `(${pageAction.toString()})(${JSON.stringify(action)}, ${JSON.stringify(includeHTML)})`
);
const originals = await page.evaluate(() => ({
  html: document.body.innerHTML,
  generic: document.getElementById("generic-fixture").innerHTML,
  ambiguous: document.getElementById("ambiguous-fixture").innerHTML,
  manual: document.getElementById("manual-fixture").innerHTML,
  dedao: document.getElementById("dedao-fixture").innerHTML
}));

const article = await evaluateAction("article");
assert.ok(article.text.includes("正文标题：如何做好一次决策"));
assert.ok(article.text.includes("作者：测试作者"));
assert.ok(article.text.includes("正文开始标记"));
assert.ok(article.text.includes("正文结束标记"));
assert.ok(article.text.includes("正文脚注：保留出处信息"));
assert.ok(Number.isFinite(article.score) && article.score > 0);
for (const marker of ["左侧课程目录污染", "站点导航污染", "正文外封面污染", "文章目录污染", "播放音频控件污染", "课程录音文件污染", "推荐阅读污染", "评论区污染", "读者讨论污染", "隐藏正文污染", "站点页脚污染"]) {
  assert.ok(!article.text.includes(marker), `article text must omit ${marker}`);
  assert.ok(!article.html.includes(marker), `article HTML must omit ${marker}`);
}
const markup = await page.evaluate((html) => {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  return {
    heading: parsed.querySelector("h1")?.textContent,
    headingColor: parsed.querySelector("h1")?.style.color,
    emphasisColor: parsed.querySelector("strong")?.style.color,
    list: parsed.querySelector("li")?.textContent,
    cell: parsed.querySelector("td")?.textContent,
    href: parsed.querySelector("a")?.getAttribute("href"),
    image: parsed.querySelector("img")?.getAttribute("src")
  };
}, article.html);
assert.equal(markup.heading, "正文标题：如何做好一次决策");
assert.equal(markup.headingColor, "rgb(21, 90, 62)");
assert.equal(markup.emphasisColor, "rgb(165, 46, 31)");
assert.equal(markup.list, "仅复制这一项");
assert.equal(markup.cell, "仅复制这一格");
assert.equal(markup.href, "http://127.0.0.1:8765/README.md");
assert.equal(markup.image, "http://127.0.0.1:8765/icons/icon32.png");
const plainArticle = await evaluateAction("article", false);
assert.equal(plainArticle.text, article.text);
assert.equal(plainArticle.html, "");
assert.equal(await page.evaluate(() => document.body.innerHTML), originals.html);

// Manual regions must keep the exact user's boundary, even inside a list/table.
for (const [id, expected, excluded] of [
  ["manual-list-item", "仅复制这一项", "相邻列表项污染"],
  ["manual-numbered-list-item", "仅复制编号八", "编号前项污染"],
  ["manual-cell", "仅复制这一格", "相邻单元格污染"]
]) {
  await isolated(`globalThis.__forceCopyRegionV1 = {element: document.getElementById(${JSON.stringify(id)}), url: location.href}`);
  const region = await evaluateAction("region");
  assert.equal(region.text.trim(), expected);
  assert.ok(region.html.includes(expected));
  assert.ok(!region.text.includes(excluded) && !region.html.includes(excluded));
  if (id === "manual-cell") {
    // A bare <td> fragment loses its element/style when pasted. Minimal table
    // context is allowed, but copying adjacent source cells is not.
    assert.deepEqual(await page.evaluate((html) => {
      const parsed = new DOMParser().parseFromString(html, "text/html");
      return { text: parsed.querySelector("td")?.textContent,
        border: parsed.querySelector("td")?.style.borderTopWidth,
        cells: parsed.querySelectorAll("td").length };
    }, region.html), { text: expected, border: "1px", cells: 1 });
  }
  if (id === "manual-numbered-list-item") {
    assert.deepEqual(await page.evaluate((html) => {
      const parsed = new DOMParser().parseFromString(html, "text/html");
      return { start: parsed.querySelector("ol")?.getAttribute("start"),
        items: [...parsed.querySelectorAll("li")].map((item) => item.textContent) };
    }, region.html), { start: "8", items: [expected] });
  }
}

await page.evaluate((html) => { document.body.innerHTML = html; }, originals.generic);
const generic = await evaluateAction("article");
assert.ok(generic.text.includes("通用正文第一段"));
assert.ok(generic.text.includes("通用正文第二段"));
assert.ok(generic.text.includes("通用容器文章标题"));
assert.ok(!generic.text.includes("无语义侧栏污染"));
assert.ok(!generic.text.includes("通用评论污染"));

// Model the live site's observed container/classes using original test prose.
// A lexical location override activates only the adapter under test; the browser
// remains on localhost and never visits or copies a real course article.
await page.evaluate((html) => { document.body.innerHTML = html; }, originals.dedao);
const dedaoBefore = await page.evaluate(() => document.body.innerHTML);
const evaluateDedao = (includeHTML = true) => isolated(`(() => {
  const location = { hostname: "www.dedao.cn", pathname: "/course/article", href: window.location.href };
  return (${pageAction.toString()})("article", ${JSON.stringify(includeHTML)});
})()`);
const dedao = await evaluateDedao();
for (const marker of ["得到结构测试标题：观察与记录", "得到结构测试作者", "得到正文开始标记", "得到正文结束标记", "得到正文列表内容", "得到要点回顾标题", "得到要点回顾内容", "得到发布时间"]) {
  assert.ok(dedao.text.includes(marker), `site article text must retain ${marker}`);
  assert.ok(dedao.html.includes(marker), `site article HTML must retain ${marker}`);
}
for (const marker of ["得到站点导航污染", "得到左侧目录污染", "得到翻页控件污染", "得到文章封面污染", "得到录音文件污染", "得到要点操作控件污染", "得到个人笔记编辑污染", "得到留言区污染", "得到读者留言污染"]) {
  assert.ok(!dedao.text.includes(marker), `site article text must omit ${marker}`);
  assert.ok(!dedao.html.includes(marker), `site article HTML must omit ${marker}`);
}
assert.equal((await evaluateDedao(false)).text, dedao.text);
assert.equal((await evaluateDedao(false)).html, "");
assert.equal(await page.evaluate(() => document.body.innerHTML), dedaoBefore);

await page.evaluate((html) => { document.body.innerHTML = html; }, originals.ambiguous);
const ambiguous = await evaluateAction("article");
assert.equal(ambiguous.text, "");
assert.equal(ambiguous.html, "");

await page.evaluate((html) => { document.body.innerHTML = html; }, originals.manual);
await isolated('globalThis.__forceCopyRegionV1 = {element: document.getElementById("manual-region"), url: location.href}');
const manual = await evaluateAction("region");
assert.ok(manual.text.includes("手动区域标题"));
assert.ok(manual.text.includes("手动区域正文"));
assert.ok(manual.text.includes("手动区域内目录应保留"));
assert.ok(manual.html.includes("手动区域内目录应保留"));
assert.ok(!manual.text.includes("所选区域外污染"));
assert.ok(!manual.text.includes("所选区域外尾部污染"));
assert.ok(!manual.html.includes("手动区域隐藏污染"));
const plainManual = await evaluateAction("region", false);
assert.equal(plainManual.text, manual.text);
assert.equal(plainManual.html, "");

await isolated('globalThis.__forceCopyRegionV1.url += "#changed"');
assert.equal((await evaluateAction("region")).text, "");
assert.equal((await evaluateAction("region")).html, "");
await isolated('globalThis.__forceCopyRegionV1.url = location.href; globalThis.__forceCopyRegionV1.element.remove()');
assert.equal((await evaluateAction("region")).text, "");
assert.equal((await evaluateAction("region")).html, "");
await isolated('delete globalThis.__forceCopyRegionV1');
assert.equal((await evaluateAction("region")).text, "");

console.log("PASS: article isolation, long catalog exclusion, title/byline/body retention, rich formatting, utility removal, generic fallback, site-specific article structure, no whole-page fallback, exact manual region, stale region rejection");
