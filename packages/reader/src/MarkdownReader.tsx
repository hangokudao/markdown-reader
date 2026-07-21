import {
  Fragment,
  createElement,
  useMemo,
  type ReactNode,
} from "react";
import type {
  Element as HastElement,
  ElementContent,
  Properties,
  Root,
  RootContent,
} from "hast";
import { parseMarkdown } from "./parseMarkdown";
import styles from "./reader.module.css";

const allowedTags = new Set([
  "a",
  "blockquote",
  "br",
  "code",
  "del",
  "em",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "li",
  "ol",
  "p",
  "pre",
  "section",
  "strong",
  "sup",
  "table",
  "tbody",
  "td",
  "th",
  "thead",
  "tr",
  "ul",
]);

type SafeProperties = Record<string, string | number | boolean | undefined>;

export interface MarkdownReaderProps {
  markdown: string;
  className?: string;
}

function stringProperty(value: Properties[string]): string | undefined {
  if (typeof value === "string" || typeof value === "number") {
    return String(value);
  }

  if (Array.isArray(value)) {
    return value.map(String).join(" ");
  }

  return undefined;
}

function safeProperties(properties: Properties): SafeProperties {
  const result: SafeProperties = {};
  const className = stringProperty(properties.className);
  const id = stringProperty(properties.id);
  const title = stringProperty(properties.title);
  const ariaHidden = properties.ariaHidden;
  const ariaLabel = stringProperty(properties.ariaLabel);
  const ariaDescribedBy = stringProperty(properties.ariaDescribedBy);
  const ariaLabelledBy = stringProperty(properties.ariaLabelledBy);
  const align = stringProperty(properties.align);

  if (className !== undefined) result.className = className;
  if (id !== undefined) result.id = id;
  if (title !== undefined) result.title = title;
  if (typeof ariaHidden === "boolean") result["aria-hidden"] = ariaHidden;
  if (ariaLabel !== undefined) result["aria-label"] = ariaLabel;
  if (ariaDescribedBy !== undefined) {
    result["aria-describedby"] = ariaDescribedBy;
  }
  if (ariaLabelledBy !== undefined) {
    result["aria-labelledby"] = ariaLabelledBy;
  }
  if (align !== undefined) result.align = align;
  if (typeof properties.colSpan === "number") result.colSpan = properties.colSpan;
  if (typeof properties.rowSpan === "number") result.rowSpan = properties.rowSpan;
  if (typeof properties.start === "number") result.start = properties.start;

  if (properties.dataFootnoteRef !== undefined) {
    result["data-footnote-ref"] = "";
  }
  if (properties.dataFootnoteBackref !== undefined) {
    result["data-footnote-backref"] = "";
  }
  if (properties.dataFootnotes !== undefined) {
    result["data-footnotes"] = "";
  }

  return result;
}

function renderChildren(
  children: readonly (ElementContent | RootContent)[],
  keyPrefix: string,
): ReactNode[] {
  return children.map((child, index) =>
    renderNode(child, `${keyPrefix}-${index}`),
  );
}

function renderLink(element: HastElement, key: string): ReactNode {
  const href = stringProperty(element.properties.href);
  const children = renderChildren(element.children, key);
  const properties = safeProperties(element.properties);

  if (href?.startsWith("#")) {
    return createElement("a", { ...properties, href, key }, children);
  }

  const className = [properties.className, styles.disabledLink]
    .filter(Boolean)
    .join(" ");

  return createElement(
    "span",
    {
      className,
      key,
      title: "링크 이동은 이번 버전에서 지원하지 않습니다.",
    },
    children,
  );
}

function renderImage(element: HastElement, key: string): ReactNode {
  const alt = stringProperty(element.properties.alt)?.trim();
  const label = alt ? `이미지: ${alt}` : "이미지";

  return createElement(
    "span",
    {
      "aria-label": label,
      className: styles.imagePlaceholder,
      key,
      role: "img",
    },
    `[${label}]`,
  );
}

function renderInput(element: HastElement, key: string): ReactNode {
  const checked = element.properties.checked === true;

  return createElement("input", {
    "aria-hidden": true,
    checked,
    disabled: true,
    key,
    readOnly: true,
    tabIndex: -1,
    type: "checkbox",
  });
}

function renderElement(element: HastElement, key: string): ReactNode {
  if (element.tagName === "a") return renderLink(element, key);
  if (element.tagName === "img") return renderImage(element, key);
  if (element.tagName === "input") return renderInput(element, key);

  if (!allowedTags.has(element.tagName)) {
    return createElement(
      Fragment,
      { key },
      renderChildren(element.children, key),
    );
  }

  return createElement(
    element.tagName,
    { ...safeProperties(element.properties), key },
    renderChildren(element.children, key),
  );
}

function renderNode(node: RootContent | Root, key: string): ReactNode {
  switch (node.type) {
    case "root":
      return createElement(
        Fragment,
        { key },
        renderChildren(node.children, key),
      );
    case "element":
      return renderElement(node, key);
    case "text":
      return node.value;
    case "comment":
    case "doctype":
      return null;
    default:
      return null;
  }
}

export function MarkdownReader({
  markdown,
  className,
}: MarkdownReaderProps): ReactNode {
  const document = useMemo(() => parseMarkdown(markdown), [markdown]);
  const articleClassName = [styles.reader, className].filter(Boolean).join(" ");

  return (
    <article aria-label="Markdown 문서" className={articleClassName}>
      {renderNode(document, "document")}
    </article>
  );
}

