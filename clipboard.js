// Keep both representations in one clipboard item: rich editors use HTML,
// while text-only destinations can use the plain-text representation.
export async function writeClipboard({ text, html }, {
  rich = true,
  clipboard = globalThis.navigator?.clipboard,
  ClipboardItemClass = globalThis.ClipboardItem
} = {}) {
  const wantsHTML = rich && Boolean(html);
  if (wantsHTML) {
    try {
      const item = new ClipboardItemClass({
        "text/plain": new Blob([text], { type: "text/plain" }),
        "text/html": new Blob([html], { type: "text/html" })
      });
      await clipboard.write([item]);
      return { format: "html", degraded: false };
    } catch (error) {
      // Image-only selections have no useful plain-text fallback.
      if (!text.trim()) throw error;
    }
  }
  await clipboard.writeText(text);
  return { format: "text", degraded: wantsHTML };
}
