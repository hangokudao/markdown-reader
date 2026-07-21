import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MarkdownReader } from "../src";

const fixture = readFileSync(
  new URL("./fixtures/security.md", import.meta.url),
  "utf8",
);

describe("MarkdownReader", () => {
  it("renders GFM content without preserving raw HTML", () => {
    const html = renderToStaticMarkup(<MarkdownReader markdown={fixture} />);

    expect(html).toContain("<table>");
    expect(html).toContain('type="checkbox"');
    expect(html).toContain("각주 본문");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("onerror");
    expect(html).not.toContain("markdownReaderXss");
    expect(html).not.toContain("markdownReaderImageXss");
  });

  it("does not emit executable or navigable Markdown URLs", () => {
    const html = renderToStaticMarkup(<MarkdownReader markdown={fixture} />);

    expect(html).not.toContain("javascript:");
    expect(html).not.toContain('href="./other.md"');
    expect(html).not.toContain('href="https://example.com"');
    expect(html).not.toContain("<img");
    expect(html).not.toContain("tracker.png");
    expect(html).toContain("[이미지: 원격 이미지]");
    expect(html).toMatch(/href=\"#user-content-fn-note\"/);
  });
});

