export type ReaderToggleResult =
  | "opened"
  | "closed"
  | "not-found"
  | "unsupported";

export function toggleGitHubReader(): ReaderToggleResult {
  const overlayId = "markdown-reader-overlay";
  const focusMarker = "data-markdown-reader-previous-focus";

  function closeOverlay(overlay: HTMLElement): void {
    document.body.inert = overlay.dataset.previousBodyInert === "true";
    overlay.remove();

    const previousFocus = document.querySelector<HTMLElement>(
      `[${focusMarker}]`,
    );
    previousFocus?.removeAttribute(focusMarker);
    previousFocus?.focus({ preventScroll: true });
  }

  const existing = document.getElementById(overlayId);
  if (existing instanceof HTMLElement) {
    const closeButton = existing.querySelector<HTMLButtonElement>(
      "[data-markdown-reader-close]",
    );
    if (closeButton !== null) closeButton.click();
    if (existing.isConnected) closeOverlay(existing);
    return "closed";
  }

  if (window.location.hostname !== "github.com") return "unsupported";

  function isVisible(element: HTMLElement): boolean {
    const style = window.getComputedStyle(element);
    const bounds = element.getBoundingClientRect();
    return (
      !element.hidden &&
      element.getAttribute("aria-hidden") !== "true" &&
      style.display !== "none" &&
      style.visibility !== "hidden" &&
      bounds.width > 0 &&
      bounds.height > 0
    );
  }

  const candidates = Array.from(
    document.querySelectorAll<HTMLElement>(
      "article.markdown-body, [data-testid='readme'] .markdown-body, .markdown-body",
    ),
  ).filter((candidate, index, all) => all.indexOf(candidate) === index);

  const source = candidates
    .filter(isVisible)
    .map((candidate) => {
      const textLength = candidate.textContent?.trim().length ?? 0;
      const semanticElements = candidate.querySelectorAll(
        "h1, h2, h3, p, li, pre, table, blockquote",
      ).length;
      const readmeBonus = candidate.closest("[data-testid='readme']") ? 5_000 : 0;
      return {
        candidate,
        score: textLength + semanticElements * 160 + readmeBonus,
        textLength,
      };
    })
    .filter(({ textLength }) => textLength >= 40)
    .sort((left, right) => right.score - left.score)[0]?.candidate;

  if (source === undefined) return "not-found";

  const allowedElements = new Set([
    "article", "main", "section", "div", "span",
    "h1", "h2", "h3", "h4", "h5", "h6", "p", "br", "hr",
    "ul", "ol", "li", "dl", "dt", "dd", "blockquote",
    "pre", "code", "kbd", "samp", "var",
    "table", "caption", "colgroup", "col", "thead", "tbody", "tfoot", "tr", "th", "td",
    "a", "img", "figure", "figcaption", "details", "summary",
    "strong", "em", "b", "i", "u", "s", "del", "ins", "mark", "small",
    "sub", "sup", "time", "cite", "q", "abbr", "dfn", "bdi", "bdo", "wbr",
    "input", "label",
  ]);
  const droppedSubtrees = new Set([
    "script", "style", "link", "meta", "base",
    "iframe", "frame", "frameset", "object", "embed", "applet",
    "template", "noscript", "svg", "canvas", "audio", "video", "source", "track",
    "form", "button", "textarea", "select", "option", "optgroup",
  ]);
  const idMap = new Map<string, string>();
  const elementIds = new WeakMap<Element, string>();
  let nextId = 1;
  for (const element of [source, ...Array.from(source.querySelectorAll("*"))]) {
    if (!element.id) continue;
    const scopedId = `markdown-reader-content-${nextId++}`;
    elementIds.set(element, scopedId);
    if (!idMap.has(element.id)) idMap.set(element.id, scopedId);
  }

  let copiedNodes = 0;

  function safeUrl(value: string, kind: "image" | "link"): string | null {
    const trimmed = value.trim();
    if (kind === "link" && trimmed.startsWith("#")) {
      const mapped = idMap.get(trimmed.slice(1));
      return mapped ? `#${mapped}` : null;
    }

    try {
      const url = new URL(trimmed, window.location.href);
      const allowed =
        kind === "image"
          ? url.protocol === "https:" || url.protocol === "http:"
          : ["https:", "http:", "mailto:", "tel:"].includes(url.protocol);
      return allowed ? trimmed : null;
    } catch {
      return null;
    }
  }

  function copyReferenceAttribute(
    sourceElement: Element,
    targetElement: HTMLElement,
    name: string,
  ): void {
    const value = sourceElement.getAttribute(name);
    if (!value) return;
    const mapped = value
      .split(/\s+/)
      .map((id) => idMap.get(id))
      .filter((id): id is string => id !== undefined);
    if (mapped.length > 0) targetElement.setAttribute(name, mapped.join(" "));
  }

  function copyNode(sourceNode: Node, depth: number): Node[] {
    copiedNodes += 1;
    if (copiedNodes > 50_000 || depth > 128) return [];
    if (sourceNode.nodeType === Node.TEXT_NODE) {
      return [document.createTextNode(sourceNode.nodeValue ?? "")];
    }
    if (sourceNode.nodeType !== Node.ELEMENT_NODE) return [];

    const sourceElement = sourceNode as HTMLElement;
    const tag = sourceElement.tagName.toLowerCase();
    if (droppedSubtrees.has(tag)) return [];
    if (!allowedElements.has(tag)) {
      return Array.from(sourceElement.childNodes).flatMap((child) =>
        copyNode(child, depth + 1),
      );
    }

    if (tag === "input") {
      if (!(sourceElement instanceof HTMLInputElement) || sourceElement.type !== "checkbox") {
        return [];
      }
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = sourceElement.checked;
      checkbox.disabled = true;
      checkbox.tabIndex = -1;
      const label = sourceElement.getAttribute("aria-label");
      if (label) checkbox.setAttribute("aria-label", label);
      return [checkbox];
    }

    const target = document.createElement(tag);
    const scopedId = elementIds.get(sourceElement);
    if (scopedId) target.id = scopedId;

    const classNames = Array.from(sourceElement.classList)
      .filter((name) => /^[a-z0-9_-]+$/i.test(name))
      .slice(0, 32);
    if (classNames.length > 0) target.className = classNames.join(" ");

    for (const name of ["dir", "lang", "title", "aria-label", "aria-hidden"]) {
      const value = sourceElement.getAttribute(name);
      if (value) target.setAttribute(name, value);
    }
    for (const name of ["aria-labelledby", "aria-describedby", "for", "headers"]) {
      copyReferenceAttribute(sourceElement, target, name);
    }

    if (tag === "a") {
      const href = sourceElement.getAttribute("href");
      const safeHref = href ? safeUrl(href, "link") : null;
      if (safeHref) target.setAttribute("href", safeHref);
    }
    if (tag === "img") {
      const src = sourceElement.getAttribute("src");
      const safeSrc = src ? safeUrl(src, "image") : null;
      const alt = sourceElement.getAttribute("alt") ?? "";
      if (!safeSrc) {
        return alt ? [document.createTextNode(`[이미지: ${alt}]`)] : [];
      }
      target.setAttribute("src", safeSrc);
      target.setAttribute("alt", alt);
      for (const name of ["width", "height"]) {
        const value = sourceElement.getAttribute(name);
        if (value && /^\d+$/.test(value)) target.setAttribute(name, value);
      }
      for (const name of ["loading", "decoding"]) {
        const value = sourceElement.getAttribute(name);
        if (value) target.setAttribute(name, value);
      }
    }

    const numericAttributes: Record<string, string[]> = {
      col: ["span", "width"],
      ol: ["start"],
      li: ["value"],
      table: ["width"],
      td: ["colspan", "rowspan"],
      th: ["colspan", "rowspan"],
    };
    for (const name of numericAttributes[tag] ?? []) {
      const value = sourceElement.getAttribute(name);
      if (value && /^\d+$/.test(value)) target.setAttribute(name, value);
    }
    if (tag === "th") {
      const scope = sourceElement.getAttribute("scope");
      if (scope && ["row", "col", "rowgroup", "colgroup"].includes(scope)) {
        target.setAttribute("scope", scope);
      }
    }
    if (tag === "details" && sourceElement.hasAttribute("open")) target.setAttribute("open", "");
    if (tag === "ol" && sourceElement.hasAttribute("reversed")) target.setAttribute("reversed", "");
    if (["time", "del", "ins"].includes(tag)) {
      const datetime = sourceElement.getAttribute("datetime");
      if (datetime) target.setAttribute("datetime", datetime);
    }
    if (["blockquote", "q", "del", "ins"].includes(tag)) {
      const cite = sourceElement.getAttribute("cite");
      const safeCite = cite ? safeUrl(cite, "link") : null;
      if (safeCite) target.setAttribute("cite", safeCite);
    }

    for (const child of Array.from(sourceElement.childNodes)) {
      target.append(...copyNode(child, depth + 1));
    }
    return [target];
  }

  const article = document.createElement("article");
  for (const child of Array.from(source.childNodes)) {
    article.append(...copyNode(child, 1));
  }
  article.classList.add("markdown-reader-article");

  const overlay = document.createElement("div");
  overlay.id = overlayId;
  overlay.dataset.previousBodyInert = String(document.body.inert);
  overlay.setAttribute("aria-label", "Markdown 읽기 보기");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("role", "dialog");

  const toolbar = document.createElement("header");
  toolbar.className = "markdown-reader-toolbar";

  const title = document.createElement("strong");
  title.className = "markdown-reader-title";
  title.textContent = "읽기 보기";

  const closeButton = document.createElement("button");
  closeButton.className = "markdown-reader-close";
  closeButton.dataset.markdownReaderClose = "";
  closeButton.type = "button";
  closeButton.textContent = "닫기";
  closeButton.setAttribute("aria-label", "Markdown 읽기 보기 닫기");

  toolbar.append(title, closeButton);
  overlay.append(toolbar, article);

  document.querySelectorAll(`[${focusMarker}]`).forEach((element) => {
    element.removeAttribute(focusMarker);
  });
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.setAttribute(focusMarker, "");
  }

  function teardown(): void {
    document.removeEventListener("keydown", handleKeyDown, true);
    closeOverlay(overlay);
  }

  function handleKeyDown(event: KeyboardEvent): void {
    if (event.key === "Escape") {
      event.preventDefault();
      teardown();
      return;
    }

    if (event.key !== "Tab") return;
    const focusable = Array.from(
      overlay.querySelectorAll<HTMLElement>(
        "a[href], button:not([disabled]), [tabindex]:not([tabindex='-1'])",
      ),
    );
    const first = focusable.at(0);
    const last = focusable.at(-1);
    if (first === undefined || last === undefined) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  closeButton.addEventListener("click", teardown, { once: true });
  document.addEventListener("keydown", handleKeyDown, true);
  document.body.inert = true;
  document.documentElement.append(overlay);
  closeButton.focus();

  return "opened";
}
