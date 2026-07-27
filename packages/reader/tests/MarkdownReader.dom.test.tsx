// @vitest-environment jsdom

import { act } from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MarkdownReader } from "../src";

const fixture = readFileSync(
  resolve(process.cwd(), "tests/fixtures/security.md"),
  "utf8",
);

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

describe("MarkdownReader DOM", () => {
  beforeEach(() => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it("renders complex GFM without invalid whitespace in table structure", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      act(() => {
        root.render(<MarkdownReader markdown={fixture} />);
      });

      expect(host.querySelector("table thead th")?.textContent).toBe("항목");
      expect(host.querySelector("table tbody td")?.textContent).toBe("표");
      expect(
        host.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked,
      ).toBe(true);
      expect(host.querySelector("section[data-footnotes]")).not.toBeNull();

      const invalidWhitespaceNodes = Array.from(
        host.querySelectorAll("table, thead, tbody, tr"),
      ).flatMap((element) =>
        Array.from(element.childNodes).filter(
          (node) =>
            node.nodeType === Node.TEXT_NODE && node.textContent?.trim() === "",
        ),
      );
      expect(invalidWhitespaceNodes).toEqual([]);

      const nestingWarnings = consoleError.mock.calls.filter((arguments_) =>
        arguments_.some(
          (value) =>
            typeof value === "string" &&
            (value.includes("cannot be a child") ||
              value.includes("whitespace text nodes")),
        ),
      );
      expect(nestingWarnings).toEqual([]);
    } finally {
      consoleError.mockRestore();
    }
  });
});
