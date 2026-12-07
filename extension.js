import { pageAction, relaxPageEvents } from "./page.js";
import { regionPicker } from "./picker.js";

export const UNLOCK_CSS = `
  :root, body, body * {
    -webkit-user-select: text !important;
    user-select: text !important;
    -webkit-touch-callout: default !important;
  }
  input, textarea, [contenteditable], [contenteditable] * {
    -webkit-user-select: auto !important;
    user-select: auto !important;
  }
`;

// activeTab grants access to the page's origin. Cross-origin frames may be denied;
// always keep the top page usable if Chrome rejects an all-frame injection.
async function inject(tabId, options) {
  try {
    return await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, ...options });
  } catch {
    return chrome.scripting.executeScript({ target: { tabId }, ...options });
  }
}

async function css(tabId, enable) {
  const method = enable ? "insertCSS" : "removeCSS";
  const options = { css: UNLOCK_CSS, origin: "USER" };
  try {
    await chrome.scripting[method]({ target: { tabId, allFrames: true }, ...options });
  } catch {
    await chrome.scripting[method]({ target: { tabId }, ...options });
  }
}

export async function setEnabled(tabId, enabled) {
  await inject(tabId, { world: "MAIN", func: relaxPageEvents, args: [enabled] });
  await inject(tabId, { func: pageAction, args: [enabled ? "enable" : "disable"] });
  // Remove any earlier injection before inserting, so repeated activation is safe.
  await css(tabId, false);
  if (enabled) await css(tabId, true);
}

export async function getStatus(tabId) {
  const results = await inject(tabId, { func: pageAction, args: ["status"] });
  return results.find((item) => item.frameId === 0)?.result?.enabled || false;
}

export async function startRegionPicker(tabId) {
  const results = await chrome.scripting.executeScript({
    target: { tabId }, func: regionPicker, args: ["start"]
  });
  return results.find((item) => item.frameId === 0)?.result || { picking: false };
}

export async function getRegionStatus(tabId) {
  const results = await chrome.scripting.executeScript({
    target: { tabId }, func: regionPicker, args: ["status"]
  });
  return Boolean(results.find((item) => item.frameId === 0)?.result?.selected);
}

function textHTML(text) {
  const escaped = text.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
  return `<div style="white-space: pre-wrap">${escaped}</div>`;
}

async function read(tabId, kind, includeHTML) {
  const options = { func: pageAction, args: [kind, includeHTML] };
  const results = kind === "region"
    ? await chrome.scripting.executeScript({ target: { tabId }, ...options })
    : await inject(tabId, options);
  const contents = results.map((item) => ({
    frameId: item.frameId,
    focused: item.result?.focused,
    score: Number(item.result?.score) || 0,
    text: item.result?.text || "",
    html: includeHTML ? item.result?.html || "" : ""
  })).filter((item) => item.text.trim() || item.html);
  let selected;
  if (kind === "page") {
    const top = contents.find((item) => item.frameId === 0);
    const seen = new Set();
    selected = top ? [top] : [];
    for (const item of contents) {
      if (item.frameId === 0) continue;
      const identity = item.text || item.html;
      if ((item.text && top?.text.includes(item.text)) || seen.has(identity)) continue;
      seen.add(identity);
      selected.push(item);
    }
  } else if (kind === "article") {
    // A frame can host the article, but navigation from other frames must never
    // be merged into it. Only the strongest article candidate is returned.
    const item = contents.sort((a, b) => b.score - a.score || a.frameId - b.frameId)[0];
    selected = item ? [item] : [];
  } else {
    const item = contents.find((item) => item.focused) ||
      contents.find((item) => item.frameId === 0) || contents[0];
    selected = item ? [item] : [];
  }
  return {
    text: selected.map((item) => item.text).filter(Boolean).join("\n\n"),
    html: includeHTML && selected.some((item) => item.html)
      ? selected.map((item) => item.html || textHTML(item.text)).join("\n") : ""
  };
}

export async function readContent(tabId, kind) {
  return read(tabId, kind, true);
}

export async function readText(tabId, kind) {
  return (await read(tabId, kind, false)).text;
}

export function friendlyError(error) {
  const message = String(error?.message || error);
  if (/chrome:|edge:|extensions gallery|webstore|cannot access|missing host permission/i.test(message)) {
    return "此页面不允许扩展运行，请在普通网页使用。嵌入页面可能需要单独打开。";
  }
  if (/No tab|No frame|removed|closed/i.test(message)) return "网页已关闭或跳转，请重新打开插件。";
  return "操作未完成，请刷新网页后重试。";
}
