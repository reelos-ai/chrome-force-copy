// Serve this extension at http://127.0.0.1:8765, then run this file in ego-browser.
await import("./browser-check.mjs");
await import("./clipboard-browser-check.mjs");
await import("./article-browser-check.mjs");
await import("./picker-browser-check.mjs");
const task = await taskSpace("force-copy-article-20261207");
await task.finish({ keep: [] });
