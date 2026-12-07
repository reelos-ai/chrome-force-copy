import { friendlyError, setEnabled } from "./extension.js";

chrome.runtime.onInstalled.addListener(async () => {
  await chrome.contextMenus.removeAll();
  chrome.contextMenus.create({
    id: "unlock-page", title: "自在复制：解除此页限制",
    contexts: ["page", "selection", "link", "image", "editable"],
    documentUrlPatterns: ["http://*/*", "https://*/*", "file:///*"]
  });
});

async function unlock(tab) {
  if (!tab?.id) return;
  try {
    await setEnabled(tab.id, true);
    await chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: "#227653" });
    await chrome.action.setBadgeText({ tabId: tab.id, text: "ON" });
    await chrome.action.setTitle({ tabId: tab.id, title: "已解除限制；刷新网页后需重新启用" });
  } catch (error) {
    await chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: "#b23b31" });
    await chrome.action.setBadgeText({ tabId: tab.id, text: "!" });
    await chrome.action.setTitle({ tabId: tab.id, title: friendlyError(error) });
  }
}
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "unlock-page") void unlock(tab);
});
chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "unlock-page") return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  await unlock(tab);
});

chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (info.status === "loading") {
    void chrome.action.setBadgeText({ tabId, text: "" }).catch(() => {});
    void chrome.action.setTitle({ tabId, title: "自在复制" }).catch(() => {});
  }
});
