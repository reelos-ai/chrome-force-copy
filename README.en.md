# Force Copy · 自在复制

[简体中文](README.md) · [Download](https://github.com/reelos-ai/chrome-force-copy/releases/latest) · [Changelog](CHANGELOG.md)

Copy web content with its formatting. Extract an article, choose a page region, or restore text selection, copying, and context menus on demand.

A Chrome Manifest V3 extension with **no build step and no external dependencies**. Content is processed locally, with no uploads, analytics, or permanent access to all websites. The extension UI is currently in Chinese.

## Features

| Action | Purpose |
| --- | --- |
| Copy article / 复制正文 | Find the main article and try to omit navigation, sidebars, players, and comments |
| Choose region / 手动选择区域 | Choose exactly which part of the page to copy |
| Copy selection / 复制选中内容 | Copy selected content without website-added text |
| Copy page / 复制整页内容 | Copy currently loaded visible content, including page navigation |
| Preserve formatting / 保留原文格式 | Carry common heading, font, color, link, list, and table formatting |
| Unlock page / 解除此页限制 | Restore common selection, copy, and context-menu interactions |

Rich copying writes both HTML and plain text. Text-only applications receive text, while rich editors can use the formatted version. The popup also provides a plain-text option.

## Install

Requires Chrome 102 or later.

1. Download the extension ZIP from [Releases](https://github.com/reelos-ai/chrome-force-copy/releases/latest) and extract it, or download the repository source.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Choose **Load unpacked**, then select the folder that directly contains `manifest.json`.
4. Pin Force Copy from Chrome's extensions menu.

No `npm install` or build command is required. See Chrome's [unpacked-extension instructions](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked).

To update, replace the files in the installed directory, reload the extension in `chrome://extensions`, and refresh the source page.

## Use

**Article:** open the popup and click **复制正文**. The Dedao course-article adapter keeps the title, author, body, key points, and publication time while omitting its directory, cover, player, and comments. Site changes may affect detection.

**Region:** click **手动选择区域**, hover over the content, and inspect the highlighted boundary. Press `↑` to expand to a parent container or `↓` to return to a smaller region. Click to confirm, reopen the popup, and click **复制所选区域**. Press `Esc` to cancel. Manual mode keeps visible content inside your chosen boundary without applying article-navigation filters. Refreshing, navigation, or removal of the selected node invalidates the region. The picker operates in the top-level document; open embedded content separately when needed.

**Unlock:** click **解除此页限制**, close the popup, select text, and copy with `⌘+C` / `Ctrl+C`. The shortcut is `Alt+Shift+C` (`Option+Shift+C` on macOS); a context-menu entry is also available. Restore with **恢复网页原有行为** or refresh the page. Inputs and editors retain their own copy handlers and shortcuts. Change conflicting shortcuts at `chrome://extensions/shortcuts`.

**Plain text:** uncheck **保留原文格式** before using a popup copy button. This setting only affects popup buttons; regular copying on an unlocked page still includes formatting. Rich-copy failures fall back to plain text with a visible notice. If clipboard writes fail, the popup offers text for manual copying.

## Privacy and permissions

The extension does not upload content, collect analytics, or read the clipboard. Extraction does not proactively download images or fonts.

| Permission | Use |
| --- | --- |
| `activeTab` | Temporary access to the current page after a user action |
| `scripting` | Content extraction, region picking, and unlock logic |
| `clipboardWrite` | Writing copied content |
| `contextMenus` | The context-menu unlock action |

Images retain their original resource URLs rather than being embedded as files. The destination application may request those resources when you paste.

## Limits

- Article detection is heuristic. Use the manual picker when it chooses the wrong region.
- Only loaded, visible content is processed. The extension does not paginate, load later chapters, or unlock paid content.
- Destination editors can remove or rearrange formatting. Missing fonts, complex layouts, pseudo-elements, and animation may not carry over.
- Image availability depends on source URLs, access permissions, and destination policies. Text inside images, canvases, and scans needs a separate OCR tool.
- Chrome internal pages, the extension store, and the built-in PDF viewer cannot be injected. Cross-origin or sandboxed frames, closed Shadow DOM, and unusual event interception may be unsupported.
- Reapply unlocking for newly added or reloaded frames. Local HTML files require **Allow access to file URLs** in the extension details.

## Development

Use Node.js 22 or later:

```bash
git clone https://github.com/reelos-ai/chrome-force-copy.git
cd chrome-force-copy
npm run check
npm test
```

No dependency installation is needed. Tests cover injection fallback, content selection, clipboard formats, and failure handling. Optional browser regression instructions are in [CONTRIBUTING.md](CONTRIBUTING.md). Browser tests write to the system clipboard and emulate part of Chrome's extension APIs; loading and permissions still need validation in Chrome.

Issues and pull requests are welcome. Please use reproduction pages without personal information.

## License

[MIT](LICENSE)
