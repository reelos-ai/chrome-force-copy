// These functions are serialized by chrome.scripting. Keep them self-contained.
export function pageAction(action, includeHTML = true) {
  const key = "__forceCopyIsolatedV1";
  const state = globalThis[key];

  function activeControl() {
    let active = document.activeElement;
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
    return active;
  }

  function selectedText() {
    const active = activeControl();
    if (active?.tagName === "INPUT" || active?.tagName === "TEXTAREA") {
      if (active.type === "password") return "";
      if (typeof active.selectionStart === "number") {
        return active.value.slice(active.selectionStart, active.selectionEnd);
      }
    }
    return String(window.getSelection() || "");
  }

  // Rebuild a detached, inert fragment from the live nodes. Computed styles are
  // needed because class names and the source page's stylesheets do not travel
  // with clipboard HTML. Never modify the page or copy its executable markup.
  function richHTML(range = null, rootOverride = null, omitNode = null, asContent = false) {
    const empty = () => asContent ? { text: "", html: "" } : "";
    const allowed = new Set(("a abbr address article aside b bdi bdo blockquote br caption cite code col colgroup " +
      "dd del details dfn div dl dt em figcaption figure footer h1 h2 h3 h4 h5 h6 header hgroup hr i ins kbd " +
      "li main mark nav ol p pre q s samp section small span strike strong sub summary sup table tbody td " +
      "tfoot th thead time tr u ul var wbr img").split(" "));
    const excluded = new Set(("script style noscript template head link meta base iframe object embed " +
      "canvas svg input textarea select option datalist").split(" "));
    const properties = ("color background-color font-family font-size font-weight font-style font-variant " +
      "font-stretch line-height letter-spacing word-spacing text-align text-indent text-transform " +
      "text-decoration-line text-decoration-style text-decoration-color white-space word-break overflow-wrap " +
      "vertical-align direction unicode-bidi list-style-type list-style-position border-collapse border-spacing " +
      "border-top-width border-top-style border-top-color border-right-width border-right-style border-right-color " +
      "border-bottom-width border-bottom-style border-bottom-color border-left-width border-left-style border-left-color " +
      "border-radius padding-top padding-right padding-bottom padding-left margin-top margin-right margin-bottom margin-left").split(" ");
    const styles = new WeakMap();
    function styleOf(node) {
      if (!styles.has(node)) styles.set(node, getComputedStyle(node));
      return styles.get(node);
    }
    function hidden(node) {
      const style = styleOf(node);
      return style.display === "none" || ["hidden", "collapse"].includes(style.visibility) ||
        style.contentVisibility === "hidden" || style.opacity === "0";
    }
    function safeURL(value, image = false) {
      if (!value) return "";
      try {
        const url = new URL(value, document.baseURI);
        if (["http:", "https:", "file:"].includes(url.protocol)) return url.href;
        if (!image && ["mailto:", "tel:"].includes(url.protocol)) return url.href;
        if (image && (url.protocol === "blob:" || /^data:image\/(png|jpe?g|gif|webp|avif|bmp);/i.test(value))) return url.href;
      } catch { /* Ignore malformed or executable URLs. */ }
      return "";
    }
    const outputDocument = document.implementation.createHTMLDocument("");
    function copyNode(source) {
      if (range && !range.intersectsNode(source)) return null;
      if (source.nodeType === Node.TEXT_NODE) {
        const start = range?.startContainer === source ? range.startOffset : 0;
        const end = range?.endContainer === source ? range.endOffset : source.length;
        const text = source.data.slice(start, end);
        return text ? outputDocument.createTextNode(text) : null;
      }
      if (source.nodeType !== Node.ELEMENT_NODE) return null;
      const tag = source.localName.toLowerCase();
      if (excluded.has(tag) || source.hasAttribute("data-force-copy-ui") || hidden(source) || omitNode?.(source)) return null;
      const computed = styleOf(source);
      const copyTag = allowed.has(tag) ? tag : computed.display.startsWith("inline") ? "span" : "div";
      const clone = outputDocument.createElement(copyTag);
      for (const property of includeHTML || !asContent ? properties : ["white-space"]) {
        const value = computed.getPropertyValue(property);
        if (value) clone.style.setProperty(property, value);
      }
      // Preserve ordinary text/table flow, without fixed positioning, page-sized
      // grids, or overflow clipping that could hide the copied text on paste.
      if (["block", "inline", "inline-block", "list-item", "table", "inline-table", "table-row",
        "table-cell", "table-row-group", "table-header-group", "table-footer-group", "table-caption",
        "table-column", "table-column-group"].includes(computed.display)) {
        clone.style.display = computed.display;
      }
      if (source.hasAttribute("dir")) clone.setAttribute("dir", source.getAttribute("dir"));
      if (source.hasAttribute("lang")) clone.setAttribute("lang", source.getAttribute("lang"));
      if (source.hasAttribute("title")) clone.setAttribute("title", source.getAttribute("title"));
      if (tag === "a") {
        const href = safeURL(source.getAttribute("href"));
        if (href) clone.setAttribute("href", href);
      }
      if (tag === "img") {
        const src = safeURL(source.currentSrc || source.getAttribute("src"), true);
        if (!src) return source.alt ? outputDocument.createTextNode(source.alt) : null;
        clone.setAttribute("src", src);
        clone.setAttribute("alt", source.alt || "");
      }
      if (["img", "table", "td", "th", "col"].includes(tag)) {
        for (const property of ["width", "height", "max-width"]) {
          clone.style.setProperty(property, computed.getPropertyValue(property));
        }
      }
      const attributes = tag === "ol" ? ["start", "reversed", "type"] : tag === "li" ? ["value"] :
        ["td", "th"].includes(tag) ? ["colspan", "rowspan", "scope"] : tag === "col" ? ["span"] : [];
      for (const name of attributes) {
        if (source.hasAttribute(name)) clone.setAttribute(name, source.getAttribute(name));
      }
      // Closed details expose only their first summary. getComputedStyle() does
      // not mark the collapsed descendants hidden, so filter them explicitly.
      if (tag === "details") clone.setAttribute("open", "");
      const summary = tag === "details" && !source.open
        ? [...source.children].find((child) => child.localName === "summary") : null;
      let firstCopiedListItem = null;
      for (const child of source.childNodes) {
        if (tag === "details" && !source.open && child !== summary) continue;
        const copied = copyNode(child);
        if (copied) {
          clone.append(copied);
          if (tag === "ol" && child.localName === "li" && !firstCopiedListItem) firstCopiedListItem = child;
        }
      }
      if (!clone.hasChildNodes() && !["img", "br", "hr", "col", "wbr"].includes(tag)) return null;
      // A partial ordered-list selection must keep its original numbering.
      if (tag === "ol" && range) {
        const items = [...source.children].filter((child) => child.localName === "li");
        let number = source.hasAttribute("start") ? source.start : source.reversed ? items.length : 1;
        for (const item of items) {
          if (item.hasAttribute("value")) number = item.value;
          if (item === firstCopiedListItem) { clone.setAttribute("start", String(number)); break; }
          number += source.reversed ? -1 : 1;
        }
      }
      return clone;
    }

    let root = rootOverride || (range ? range.commonAncestorContainer : document.body);
    if (root?.nodeType === Node.TEXT_NODE) root = root.parentElement;
    if (!root || root.nodeType !== Node.ELEMENT_NODE) return empty();
    // Include inline ancestors and structural parents even for a range entirely
    // inside a text node; cloneContents alone would lose their formatting.
    if (range && !rootOverride) {
      while (root.parentElement && root !== document.body &&
        ["inline", "inline-block", "contents"].includes(styleOf(root).display)) root = root.parentElement;
      root = root.closest("table,ol,ul,dl") || root;
    }
    for (let ancestor = root; ancestor; ancestor = ancestor.parentElement) {
      if (hidden(ancestor) || excluded.has(ancestor.localName)) return empty();
      if (ancestor.localName === "details" && !ancestor.open && ancestor !== root) {
        const summary = [...ancestor.children].find((child) => child.localName === "summary");
        if (!summary?.contains(root)) return empty();
      }
    }
    const clone = copyNode(root);
    if (!clone) return empty();
    // Backgrounds are not inherited in CSS, but a selected paragraph can be
    // visibly sitting on an ancestor's colored panel.
    if (clone.style && ["transparent", "rgba(0, 0, 0, 0)"].includes(clone.style.backgroundColor)) {
      for (let ancestor = root.parentElement; ancestor; ancestor = ancestor.parentElement) {
        const background = styleOf(ancestor).backgroundColor;
        if (!["transparent", "rgba(0, 0, 0, 0)"].includes(background)) {
          clone.style.backgroundColor = background;
          break;
        }
      }
    }
    const container = outputDocument.createElement("div");
    let markup = clone;
    // A manually chosen cell/list item needs valid clipboard structure, while
    // keeping the exact boundary (no neighbouring cells/items are copied).
    if (rootOverride && ["td", "th", "tr", "tbody", "thead", "tfoot", "caption", "col", "colgroup"].includes(clone.localName)) {
      const table = outputDocument.createElement("table");
      const originalTable = root.closest("table");
      if (originalTable) {
        table.style.borderCollapse = styleOf(originalTable).borderCollapse;
        table.style.borderSpacing = styleOf(originalTable).borderSpacing;
      }
      let parent = table;
      if (["td", "th", "tr"].includes(clone.localName)) {
        const body = outputDocument.createElement("tbody");
        parent.append(body);
        parent = body;
      }
      if (["td", "th"].includes(clone.localName)) {
        const row = outputDocument.createElement("tr");
        parent.append(row);
        parent = row;
      }
      if (clone.localName === "col") {
        const group = outputDocument.createElement("colgroup");
        parent.append(group);
        parent = group;
      }
      parent.append(clone);
      markup = table;
    } else if (rootOverride && clone.localName === "li") {
      const list = outputDocument.createElement(root.parentElement?.localName === "ol" ? "ol" : "ul");
      if (list.localName === "ol") {
        const source = root.parentElement;
        const items = [...source.children].filter((child) => child.localName === "li");
        let number = source.hasAttribute("start") ? source.start : source.reversed ? items.length : 1;
        for (const item of items) {
          if (item.hasAttribute("value")) number = item.value;
          if (item === root) break;
          number += source.reversed ? -1 : 1;
        }
        list.setAttribute("start", String(number));
        if (source.reversed) list.setAttribute("reversed", "");
      }
      list.append(clone);
      markup = list;
    }
    container.append(markup);
    if (asContent) {
      // Produce text from the very same pruned tree as HTML. Using the live
      // root.innerText here would put removed menus/comments back into text-only
      // pastes. The detached tree never loads resources or changes the page.
      function textOf(node, preserve = false) {
        if (node.nodeType === Node.TEXT_NODE) return preserve ? node.data : node.data.replace(/[\t\r\n\f ]+/g, " ");
        if (node.nodeType !== Node.ELEMENT_NODE) return "";
        if (node.localName === "br") return "\n";
        const whiteSpace = node.style.whiteSpace;
        preserve = whiteSpace ? /^(pre|break-spaces)/.test(whiteSpace) : preserve;
        let text = "";
        for (const child of node.childNodes) {
          let part = textOf(child, preserve);
          if (!preserve && text.endsWith("\n")) part = part.replace(/^[ \t]+/, "");
          if (!preserve && part.startsWith("\n")) {
            text = text.replace(/[ \t]+$/, "");
            if (text.endsWith("\n")) { text = text.replace(/\n+$/, "\n"); part = part.replace(/^\n+/, "\n"); }
          }
          text += part;
        }
        if (["td", "th"].includes(node.localName)) return text.trim() + "\t";
        if (/^(block|list-item|table|table-row|table-row-group|table-header-group|table-footer-group)$/.test(node.style.display) ||
          /^(article|main|section|div|p|h[1-6]|blockquote|pre|ol|ul|li|dl|dt|dd|hr)$/.test(node.localName)) {
          return "\n" + (preserve ? text : text.trim()) + "\n";
        }
        return text;
      }
      return { text: textOf(clone).trim(), html: includeHTML ? container.innerHTML : "" };
    }
    return container.innerHTML;
  }

  function articleNoise(node) {
    if (node.matches("nav,aside,form,button,audio,video,[role='navigation'],[role='complementary'],[role='button'],[role='dialog'],[data-force-copy-ui]")) return true;
    const names = [node.id, node.getAttribute("class"), node.getAttribute("aria-label")].filter(Boolean)
      .join(" ").replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase();
    if (/(^|[\s_-])(sidebar|side-bar|toc|table-of-contents|catalog|catalogue|directory|navigation|navbar|breadcrumbs?|menu|related|recommendations?|recommended|comments?|discussion|share|social|toolbar|pagination|pager|player|audio|video|advertisement|advertising|ads?|cookie|modal|login)(?=$|[\s_-])/.test(names)) return true;
    if (/目录|侧栏|导航|评论区|相关推荐/.test(node.getAttribute("aria-label") || "")) return true;
    // Verified on the current 得到 course article DOM. These controls and
    // comments are siblings/descendants of the central article container.
    return /(^|\.)dedao\.cn$/.test(location.hostname) && node.matches(
      ".pageControl,.article-settings,.article-cover,.dd-audio,.my-comment,.message-v2,.em-menu-wrapper-select,.elite-add-to-note"
    );
  }

  function findArticle() {
    const ignoredTags = new Set("script style noscript template head iframe object embed canvas svg input textarea select option".split(" "));
    const metrics = new WeakMap();
    const candidates = [];
    function visit(node, depth = 0) {
      const result = { chars: 0, links: 0, prose: 0, punctuation: 0, headings: 0 };
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.data.replace(/\s+/g, " ").trim();
        result.chars = text.length;
        result.punctuation = (text.match(/[。！？.!?，,；;]/g) || []).length;
        return result;
      }
      if (node.nodeType !== Node.ELEMENT_NODE || ignoredTags.has(node.localName) || articleNoise(node)) return result;
      const style = getComputedStyle(node);
      if (style.display === "none" || ["hidden", "collapse"].includes(style.visibility) ||
        style.opacity === "0" || style.contentVisibility === "hidden") return result;
      const closed = node.localName === "details" && !node.open;
      const summary = closed ? [...node.children].find((child) => child.localName === "summary") : null;
      for (const child of node.childNodes) {
        if (closed && child !== summary) continue;
        const childResult = visit(child, depth + 1);
        for (const key of Object.keys(result)) result[key] += childResult[key];
      }
      if (node.localName === "a") result.links = result.chars;
      if (["p", "pre", "blockquote"].includes(node.localName) && result.chars >= 35 && result.links < result.chars / 2) result.prose++;
      if (/^h[1-3]$/.test(node.localName) || node.matches(".article-title,.post-title")) result.headings++;
      metrics.set(node, result);
      if (/^(article|main|section|div)$/.test(node.localName) || node.matches("[role='main'],[role='article'],[itemprop~='articleBody']")) {
        const names = (node.id + " " + node.className).replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase();
        const semantic = node.matches("article,[role='article']") ? 3 :
          node.matches("[itemprop~='articleBody']") ? 2 : node.matches("main,[role='main']") ? 1 : 0;
        const named = /(^|[\s_-])(article|post|entry|story|prose|reading|markdown)(?=$|[\s_-])/.test(names);
        const density = result.links / Math.max(1, result.chars);
        if (result.chars >= (semantic >= 2 || named ? 60 : 180) && density < 0.5 &&
          (result.prose >= 2 || result.punctuation >= 5 || semantic >= 2)) {
          const score = (Math.sqrt(result.chars) * 16 + Math.min(result.prose, 60) * 28 +
            Math.min(result.punctuation, 100) * 2) * (1 - density) ** 2 +
            semantic * 100 + (named ? 150 : 0) + Math.min(result.headings, 3) * 15 + Math.min(depth, 20);
          candidates.push({ root: node, score, semantic, named });
        }
      }
      return result;
    }
    if (!document.body) return null;
    visit(document.body);
    // The screenshot's desired region begins at the title, below the cover.
    // Use the verified site container and apply the same noise filtering to it.
    if (/(^|\.)dedao\.cn$/.test(location.hostname) && location.pathname === "/course/article") {
      const root = document.querySelector(".article-body-wrap");
      const body = root?.querySelector(".article-body .editor-show");
      if (body && root.querySelector(".article-title") && metrics.get(body)?.chars >= 60) return { root, score: 1000000 };
    }
    candidates.sort((a, b) => b.score - a.score);
    const best = candidates[0];
    if (!best) return null;
    const competitor = candidates.find((candidate) => candidate !== best &&
      !candidate.root.contains(best.root) && !best.root.contains(candidate.root));
    if (!best.named && best.semantic < 2 && competitor?.score >= best.score * 0.9) return null;
    // A title/byline often sits just outside articleBody. Include that small
    // surrounding container without climbing out to a whole-page wrapper.
    for (let count = 0; count < 2; count++) {
      const parent = best.root.parentElement;
      if (!parent || parent === document.body || parent === document.documentElement) break;
      const before = metrics.get(best.root);
      const after = metrics.get(parent);
      const heading = [...parent.querySelectorAll("h1,h2,.article-title,.post-title")]
        .find((node) => !best.root.contains(node) && !articleNoise(node));
      if (!heading || !after || after.chars > before.chars * 1.25 + 200 || after.links > after.chars * 0.35) break;
      best.root = parent;
    }
    return best;
  }

  function selectionContent() {
    const text = selectedText();
    const active = activeControl();
    if (!includeHTML || /^(INPUT|TEXTAREA)$/.test(active?.tagName || "")) return { text, html: "" };
    const selection = window.getSelection();
    const fragments = [];
    try {
      for (let index = 0; index < (selection?.rangeCount || 0); index++) {
        const range = selection.getRangeAt(index);
        if (!range.collapsed) fragments.push(richHTML(range));
      }
    } catch { /* Text copying still works if a page changes during extraction. */ }
    return { text, html: fragments.join("\n") };
  }

  if (action === "status") return { enabled: Boolean(state), top: window === window.top };
  if (action === "selection") return { ...selectionContent(), focused: document.hasFocus() };
  if (action === "article" || action === "region") {
    const region = globalThis.__forceCopyRegionV1;
    const candidate = action === "article" ? findArticle() :
      region?.element?.isConnected && region.element.ownerDocument === document && region.url === location.href
        ? { root: region.element, score: 0 } : null;
    if (!candidate) return { text: "", html: "", score: 0 };
    const content = richHTML(null, candidate.root, action === "article" ? articleNoise : null, true);
    return { ...content, score: candidate.score, top: window === window.top };
  }
  if (action === "page") {
    let html = "";
    if (includeHTML) {
      try { html = richHTML(); } catch { /* Keep the plain-text fallback. */ }
    }
    return { text: document.body?.innerText || "", html, top: window === window.top };
  }
  if (action === "disable") {
    state?.abort.abort();
    delete globalThis[key];
    return { enabled: false };
  }
  if (state?.version === 3) return { enabled: true };
  state?.abort.abort();

  const abort = new AbortController();
  const options = { capture: true, signal: abort.signal };
  const editable = (event) => event.composedPath().some((node) =>
    node?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(node?.tagName || ""));
  for (const name of ["contextmenu", "selectstart", "dragstart"]) {
    window.addEventListener(name, (event) => {
      if (name !== "contextmenu" && editable(event)) return;
      event.stopImmediatePropagation();
    }, options);
  }
  window.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && !event.altKey &&
        ["c", "a"].includes(event.key.toLowerCase()) && !editable(event)) {
      event.stopImmediatePropagation();
    }
  }, options);
  window.addEventListener("copy", (event) => {
    if (!event.clipboardData || editable(event)) return;
    const { text, html } = selectionContent();
    if (!text && !html) return;
    event.clipboardData.clearData();
    event.clipboardData.setData("text/plain", text);
    if (html) event.clipboardData.setData("text/html", html);
    event.preventDefault();
    event.stopImmediatePropagation();
  }, options);
  globalThis[key] = { abort, version: 3 };
  return { enabled: true };
}

// Relax earlier page listeners too, including window-level capture listeners.
// This runs only in MAIN; extension-world Event methods remain untouched.
export function relaxPageEvents(enable) {
  const key = "__forceCopyMainV1";
  const existing = globalThis[key];
  if (!enable) {
    if (existing) {
      for (const [name, entry] of Object.entries(existing)) {
        // Do not overwrite another script's later replacement.
        if (Event.prototype[name] === entry.wrapper) {
          Object.defineProperty(Event.prototype, name, entry.descriptor);
        }
      }
      delete globalThis[key];
    }
    return;
  }
  if (existing) return;

  const protectedEvent = (event) => {
    const editable = event.composedPath().some((node) =>
      node?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(node?.tagName || ""));
    if (event.type === "contextmenu") return true;
    if (editable) return false;
    if (["copy", "selectstart", "dragstart"].includes(event.type)) return true;
    return event.type === "keydown" && (event.ctrlKey || event.metaKey) &&
      !event.altKey && ["c", "a"].includes(event.key?.toLowerCase());
  };
  const originals = {};
  for (const name of ["preventDefault", "stopPropagation", "stopImmediatePropagation"]) {
    const descriptor = Object.getOwnPropertyDescriptor(Event.prototype, name);
    const wrapper = function (...args) {
      if (!protectedEvent(this)) return descriptor.value.apply(this, args);
    };
    Object.defineProperty(Event.prototype, name, { ...descriptor, value: wrapper });
    originals[name] = { descriptor, wrapper };
  }
  globalThis[key] = originals;
}
