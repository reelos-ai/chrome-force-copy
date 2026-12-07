# 贡献指南

欢迎修复问题、改进正文识别和补充测试。扩展使用原生 JavaScript，无需构建或安装依赖。

## 本地验证

需要 Node.js 22 或更高版本。在仓库根目录运行：

```bash
npm run check
npm test
```

然后在 `chrome://extensions` 开启开发者模式，将仓库根目录作为已解压扩展加载。修改后重新加载扩展，再刷新测试网页。

## 浏览器回归

浏览器脚本使用 ego-browser 环境，不属于运行扩展所需的依赖。已安装该工具时，先运行 `ego-browser skill` 阅读与当前版本匹配的操作说明。

在仓库根目录启动本地测试服务器：

```bash
python3 -m http.server 8765 --bind 127.0.0.1
```

另开终端，在同一仓库根目录执行以下命令（macOS / Linux）：

```bash
force_copy_tests=$(node -p "JSON.stringify(require('node:url').pathToFileURL(require('node:path').resolve('tests/run-browser-check.mjs')).href)")
ego-browser nodejs -e "await import($force_copy_tests)"
```

脚本使用本地合成页面，验证 DOM 提取、计算样式、正文过滤、选区边界、原生复制粘贴及手动区域选择；成功后关闭测试空间。测试会改写系统剪贴板。完成后用 `Ctrl+C` 停止测试服务器。

面板测试模拟了 Chrome 的标签页与脚本注入 API。提交前也应在实际 Chrome 扩展环境中检查所改功能，尤其是页面权限、面板关闭后继续选择区域和重新加载后的行为。

## 打包

需要 Python 3，在仓库根目录运行：

```bash
python3 scripts/package.py
```

脚本在 `dist/` 生成可解压安装的 ZIP 和 `SHA256SUMS.txt`，不需要第三方 Python 包。发布前请检查版本号、更新记录，并验证 ZIP 解压后的目录可以加载。

## 报告问题

请在 Issue 中提供：

- 扩展版本、Chrome 版本和操作系统。
- 操作步骤、期望结果与实际结果。
- 可公开访问的页面，或使用自编文字构建的最小 HTML 复现。
- 复制格式问题还应注明粘贴到哪个应用，以及使用普通粘贴还是纯文本粘贴。

不要提交登录凭据、Cookie、个人信息、私人页面快照或未经授权公开的文章内容。可以保留页面结构，用合成文字替代实际内容。

## 提交修改

- 一次 Pull Request 聚焦一个问题或功能，说明行为变化与验证结果。
- 修复提取、复制或选择问题时，优先补充能复现问题的测试页面和断言。
- `chrome.scripting.executeScript` 使用的函数会被序列化；保持注入函数自包含，不要依赖模块外的闭包变量。
- 复制代码应保留源页面，避免修改其 DOM、样式或编辑器行为；正文的 HTML 与纯文本应应用一致的过滤。
- 不增加追踪、上传、远程代码或不必要的权限。新增依赖或权限时，请在 PR 中说明具体用途。
- 用户可见文案目前为中文；文档变化请同步检查中英文 README。

贡献将按仓库的 [MIT 许可证](LICENSE) 提供。
