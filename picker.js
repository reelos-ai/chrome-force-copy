// Serialized by chrome.scripting: keep every helper inside this function.
export function regionPicker(action) {
  const selectedKey = "__forceCopyRegionV1";
  const pickerKey = "__forceCopyPickerV1";
  const selected = globalThis[selectedKey];
  const validSelection = Boolean(selected?.element?.isConnected &&
    selected.element.ownerDocument === document && selected.url === location.href);
  if (!validSelection) delete globalThis[selectedKey];
  if (action === "status") return { selected: validSelection };
  if (action === "clear") {
    globalThis[pickerKey]?.cleanup();
    delete globalThis[selectedKey];
    return { selected: false };
  }
  if (action === "cancel") {
    globalThis[pickerKey]?.cleanup();
    return { selected: validSelection, picking: false };
  }
  if (action !== "start") return { selected: validSelection };

  globalThis[pickerKey]?.cleanup();
  const abort = new AbortController();
  const eventOptions = { capture: true, signal: abort.signal };
  const host = document.createElement("div");
  host.setAttribute("data-force-copy-ui", "picker");
  // All visuals are in a shadow tree; source styles/attributes stay untouched.
  for (const [property, value] of Object.entries({
    all: "initial", position: "fixed", top: "0", left: "0", width: "0", height: "0",
    "z-index": "2147483647", "pointer-events": "none", display: "block"
  })) host.style.setProperty(property, value, "important");
  const shadow = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = `
    :host { pointer-events: none; }
    .box { position: fixed; box-sizing: border-box; border: 3px solid #28754e;
      background: rgba(40,117,78,.09); pointer-events: none; display: none; }
    .hint { position: fixed; top: 12px; left: 50%; transform: translateX(-50%);
      box-sizing: border-box; width: max-content; max-width: calc(100vw - 24px);
      border: 1px solid #dce5db; border-radius: 10px; padding: 12px 16px;
      background: #ffffff; color: #253e2d; box-shadow: 0 3px 18px #0002;
      font: 14px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      text-align: center; white-space: normal; pointer-events: none; }
    .detail { display: block; margin-top: 3px; font-size: 12px; color: #64766a; }
  `;
  const box = document.createElement("div");
  box.className = "box";
  const hint = document.createElement("div");
  hint.className = "hint";
  hint.setAttribute("role", "status");
  hint.setAttribute("aria-live", "polite");
  const instructions = document.createElement("div");
  instructions.textContent = "移动鼠标选择区域 · ↑扩大 · ↓缩小 · 点击确认 · Esc取消";
  const detail = document.createElement("span");
  detail.className = "detail";
  detail.textContent = "将鼠标移到正文上，再用 ↑ 扩大到整篇内容。";
  hint.append(instructions, detail);
  shadow.append(style, box, hint);
  document.documentElement.append(host);

  let candidate = null;
  let hoverLeaf = null;
  const smaller = [];
  let animation = 0;
  let noticeTimer = 0;
  let done = false;
  function cleanup() {
    abort.abort();
    cancelAnimationFrame(animation);
    clearTimeout(noticeTimer);
    host.remove();
    if (globalThis[pickerKey]?.cleanup === cleanup) delete globalThis[pickerKey];
  }
  globalThis[pickerKey] = { cleanup };

  function parentOf(element) {
    return element.parentElement || element.getRootNode()?.host || null;
  }
  function contains(ancestor, element) {
    // Element.contains() stops at a shadow boundary; the picker can encounter
    // open shadow content through PointerEvent.composedPath().
    for (let node = element; node; node = parentOf(node)) {
      if (node === ancestor) return true;
    }
    return false;
  }
  function eligible(element) {
    if (!element || element.nodeType !== Node.ELEMENT_NODE || element.ownerDocument !== document ||
      element === document.documentElement || element === document.body ||
      element === host || element.closest("[data-force-copy-ui]")) return false;
    const computed = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return computed.display !== "none" && computed.visibility === "visible" &&
      computed.opacity !== "0" && rect.width > 0 && rect.height > 0;
  }
  function blockAt(element) {
    if (!eligible(element)) return null;
    let block = element;
    while (["inline", "contents"].includes(getComputedStyle(block).display)) {
      const parent = parentOf(block);
      if (!eligible(parent)) break;
      block = parent;
    }
    return block;
  }
  function targetOf(event) {
    return event.composedPath().find((node) => node?.nodeType === Node.ELEMENT_NODE && node !== host);
  }
  function paint() {
    animation = 0;
    if (!candidate?.isConnected) {
      candidate = null;
      box.style.display = "none";
      return;
    }
    const rect = candidate.getBoundingClientRect();
    box.style.display = "block";
    box.style.left = `${rect.left}px`;
    box.style.top = `${rect.top}px`;
    box.style.width = `${rect.width}px`;
    box.style.height = `${rect.height}px`;
    const count = Array.from(candidate.innerText || candidate.textContent || "").length;
    detail.textContent = `当前区域约 ${count.toLocaleString("zh-CN")} 字 · 点击确认后，回到插件复制所选区域。`;
  }
  function repaint() {
    if (!animation) animation = requestAnimationFrame(paint);
  }
  function hover(event) {
    if (done) return;
    const leaf = blockAt(targetOf(event));
    if (leaf === hoverLeaf) return;
    hoverLeaf = leaf;
    // Scrolling can put another paragraph under a stationary pointer. Keep a
    // keyboard-expanded region selected until the pointer leaves that region.
    if (smaller.length && candidate?.isConnected && leaf && contains(candidate, leaf)) {
      repaint();
      return;
    }
    candidate = leaf;
    smaller.length = 0;
    paint();
  }
  function stop(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
  function confirm(event) {
    if (done || event.button !== 0) return;
    stop(event);
    const target = targetOf(event);
    // Keyboard expansion remains active when clicking a descendant.
    if (!candidate?.isConnected || !contains(candidate, target)) {
      candidate = blockAt(target);
    }
    if (!candidate) return;
    globalThis[selectedKey] = { element: candidate, url: location.href };
    done = true;
    abort.abort();
    cancelAnimationFrame(animation);
    box.style.display = "none";
    instructions.textContent = "已选中区域";
    detail.textContent = "请重新打开插件，点击「复制所选区域」。";
    noticeTimer = setTimeout(cleanup, 5000);
  }
  function keydown(event) {
    if (event.key === "Escape") {
      stop(event);
      cleanup();
    } else if (["ArrowUp", "ArrowDown"].includes(event.key)) {
      stop(event);
      if (!candidate) return;
      if (event.key === "ArrowUp") {
        const parent = parentOf(candidate);
        if (eligible(parent)) {
          smaller.push(candidate);
          candidate = parent;
        }
      } else if (smaller.length) {
        candidate = smaller.pop();
      }
      paint();
    }
  }
  window.addEventListener("pointermove", hover, eventOptions);
  // Prevent text selection, link activation, and editable focus while picking.
  for (const name of ["pointerdown", "mousedown", "pointerup", "mouseup", "auxclick"]) {
    window.addEventListener(name, stop, eventOptions);
  }
  window.addEventListener("click", confirm, eventOptions);
  window.addEventListener("keydown", keydown, eventOptions);
  window.addEventListener("scroll", repaint, { capture: true, passive: true, signal: abort.signal });
  window.addEventListener("resize", repaint, { passive: true, signal: abort.signal });
  window.addEventListener("pagehide", cleanup, { once: true, signal: abort.signal });
  return { picking: true, selected: validSelection };
}
