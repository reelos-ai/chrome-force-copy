import { friendlyError, getRegionStatus, getStatus, readContent, readText, setEnabled, startRegionPicker } from "./extension.js";
import { writeClipboard } from "./clipboard.js";

const $ = (id) => document.getElementById(id);
let tabId;
let enabled = false;
let hasRegion = false;
const controls = [...document.querySelectorAll("button, #rich-copy")];
function status(text, error = false) {
  $("status").textContent = text;
  $("status").classList.toggle("error", error);
}
function render() {
  $("unlock").textContent = enabled ? "已解除限制 · 再次应用 ↗" : "解除此页限制 ↗";
  $("dot").classList.toggle("on", enabled);
  $("restore").disabled = !enabled;
  $("copy-region").hidden = !hasRegion;
}
async function busy(task) {
  controls.forEach((control) => { control.disabled = true; });
  $("fallback").hidden = true;
  try { await task(); } catch (error) { status(friendlyError(error), true); }
  finally {
    controls.forEach((control) => { control.disabled = false; });
    render();
  }
}
async function copy(kind) {
  const rich = $("rich-copy").checked;
  const content = rich ? await readContent(tabId, kind) : { text: await readText(tabId, kind), html: "" };
  const { text, html } = content;
  if (!text.trim() && !html) {
    const messages = {
      article: "未找到明确正文，请使用「手动选择区域」。",
      region: "所选区域已失效，请重新选择。",
      selection: "请先在网页中选中内容；无法选中时，先解除限制。"
    };
    if (kind === "region") hasRegion = await getRegionStatus(tabId);
    status(messages[kind] || "没有读到可复制内容，扫描件中的文字需要 OCR。", true);
    return;
  }
  const scope = kind === "article" ? "正文" : kind === "region" ? "所选区域" : "";
  try {
    const result = await writeClipboard(content, { rich });
    if (result.degraded) {
      status("富文本写入失败，已改为复制纯文本，未保留格式。", true);
    } else if (result.format === "html") {
      status(scope ? `已复制${scope}，保留原文格式。请粘贴到支持富文本的编辑器。` : "已复制富文本。粘贴到支持格式的编辑器即可保留样式。");
    } else {
      status(`已复制${scope ? `${scope}的` : ""}纯文本，共 ${Array.from(text).length.toLocaleString("zh-CN")} 个字符。`);
    }
  } catch {
    if (!text.trim()) {
      status("富文本写入失败，当前内容没有可供手动复制的文字。请重新尝试。", true);
      return;
    }
    $("manual").value = text;
    $("fallback").hidden = false;
    $("manual").focus();
    $("manual").select();
    status("剪贴板写入失败，纯文本已选中，可按 ⌘ / Ctrl + C 手动复制。", true);
  }
}
$("unlock").addEventListener("click", () => busy(async () => {
  await setEnabled(tabId, true);
  enabled = true;
  await chrome.action.setBadgeBackgroundColor({ tabId, color: "#227653" });
  await chrome.action.setBadgeText({ tabId, text: "ON" });
  status("已解除限制。回到网页拖选并复制，可保留原文格式。刷新后需重新启用。");
}));
$("restore").addEventListener("click", () => busy(async () => {
  await setEnabled(tabId, false);
  enabled = false;
  await chrome.action.setBadgeText({ tabId, text: "" });
  await chrome.action.setTitle({ tabId, title: "自在复制" });
  status("已恢复网页原有行为。");
}));
$("selection").addEventListener("click", () => busy(() => copy("selection")));
$("page").addEventListener("click", () => busy(() => copy("page")));
$("article").addEventListener("click", () => busy(() => copy("article")));
$("copy-region").addEventListener("click", () => busy(() => copy("region")));
$("pick-region").addEventListener("click", () => busy(async () => {
  const result = await startRegionPicker(tabId);
  if (!result?.picking) throw new Error("Region picker did not start");
  window.close();
}));

try {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error("No tab");
  tabId = tab.id;
  const url = new URL(tab.url || "chrome://newtab");
  $("site").textContent = url.hostname || "本地文件";
  if (!["http:", "https:", "file:"].includes(url.protocol)) throw new Error("Cannot access chrome: page");
  [enabled, hasRegion] = await Promise.all([getStatus(tabId), getRegionStatus(tabId)]);
  controls.forEach((control) => { control.disabled = false; });
  render();
  if (hasRegion) status("已选择页面区域，点击「复制所选区域」即可复制。刷新或切换页面后需重新选择。");
  else if (enabled) status("此页已启用，可直接回到网页复制。");
} catch (error) {
  status(friendlyError(error), true);
}
