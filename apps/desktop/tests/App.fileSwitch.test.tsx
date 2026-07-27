// @vitest-environment jsdom

import { act, useEffect } from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const backend = vi.hoisted(() => ({
  chooseRoot: vi.fn(),
  listDirectory: vi.fn(),
  readMarkdown: vi.fn(),
  saveMarkdown: vi.fn(),
}));
const windowApi = vi.hoisted(() => ({
  onCloseRequested: vi.fn(),
}));
const sourceEditorMock = vi.hoisted(() => ({
  failuresRemaining: 0,
}));

vi.mock("../src/backend", () => backend);
vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => windowApi,
}));
vi.mock("../src/SourceEditor", () => ({
  SourceEditor: ({
    ariaLabel,
    initialValue,
    isVisible,
    onChange,
  }: {
    ariaLabel?: string;
    initialValue: string;
    isVisible: boolean;
    onChange: (value: string) => void;
  }) => {
    useEffect(() => {
      if (
        initialValue.includes("<!-- throw-editor -->") &&
        sourceEditorMock.failuresRemaining > 0
      ) {
        sourceEditorMock.failuresRemaining -= 1;
        throw new Error("source editor effect failed");
      }
    }, [initialValue]);

    return (
      <textarea
        aria-label={ariaLabel}
        defaultValue={initialValue}
        hidden={!isVisible}
        onInput={(event) => onChange(event.currentTarget.value)}
      />
    );
  },
}));
vi.mock("@markdown-reader/reader", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@markdown-reader/reader")>();

  return {
    ...actual,
    MarkdownReader: ({
      locale,
      markdown,
    }: {
      locale?: "ko" | "en";
      markdown: string;
    }) => {
      if (markdown.includes("<!-- throw-reader -->")) {
        throw new Error("reader render failed");
      }

      return <actual.MarkdownReader locale={locale} markdown={markdown} />;
    },
  };
});

import { App } from "../src/App";
import { LANGUAGE_STORAGE_KEY } from "../src/i18n";

const readme = readFileSync(resolve(process.cwd(), "../../README.md"), "utf8");
const securityFixture = readFileSync(
  resolve(process.cwd(), "../../packages/reader/tests/fixtures/security.md"),
  "utf8",
);

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const originalDocumentLanguage = document.documentElement.lang;
const originalNavigatorLanguage = window.navigator.language;

function setNavigatorLanguage(language: string): void {
  Object.defineProperty(window.navigator, "language", {
    configurable: true,
    value: language,
  });
}

async function clickButton(label: string): Promise<void> {
  const button = Array.from(host.querySelectorAll("button")).find(
    (candidate) => candidate.textContent?.trim() === label,
  );
  expect(button).toBeDefined();

  await act(async () => {
    button?.click();
    await Promise.resolve();
    await Promise.resolve();
  });
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

async function replaceSource(markdown: string): Promise<void> {
  const editor = host.querySelector<HTMLTextAreaElement>(
    'textarea[aria-label="Markdown 소스 편집기"]',
  );
  expect(editor).not.toBeNull();

  await act(async () => {
    if (editor !== null) {
      editor.value = markdown;
      editor.dispatchEvent(new Event("input", { bubbles: true }));
    }
    await Promise.resolve();
  });
}

describe("App file switching", () => {
  beforeEach(() => {
    window.localStorage.clear();
    setNavigatorLanguage("ko-KR");
    backend.chooseRoot.mockReset();
    backend.listDirectory.mockReset();
    backend.readMarkdown.mockReset();
    backend.saveMarkdown.mockReset();
    windowApi.onCloseRequested.mockReset();
    sourceEditorMock.failuresRemaining = 0;

    backend.chooseRoot.mockResolvedValue({
      displayPath: "C:\\docs",
      name: "docs",
      rootId: 1,
    });
    backend.listDirectory.mockResolvedValue([
      { kind: "file", name: "first.md", relativePath: "first.md" },
      { kind: "file", name: "second.md", relativePath: "second.md" },
    ]);
    backend.readMarkdown.mockImplementation(
      (_rootId: number, relativePath: string) =>
        Promise.resolve({
          revision: `${relativePath}-revision`,
          text: relativePath === "first.md" ? readme : securityFixture,
        }),
    );
    backend.saveMarkdown.mockResolvedValue({ revision: "saved-revision" });
    windowApi.onCloseRequested.mockResolvedValue(vi.fn());

    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    window.localStorage.clear();
    document.documentElement.lang = originalDocumentLanguage;
    setNavigatorLanguage(originalNavigatorLanguage);
  });

  it("keeps the app rendered after opening a second Markdown file", async () => {
    await act(async () => {
      root.render(<App />);
    });

    await clickButton("폴더 선택");
    await clickButton("Mfirst.md");
    expect(host.textContent).toContain("로컬 Markdown 문서를 편안하게 읽고");

    await clickButton("Msecond.md");

    expect(host.querySelector("main")).not.toBeNull();
    expect(host.textContent).toContain("안전성 fixture");
  });

  it("renders prototype-colliding directory names without losing the app shell", async () => {
    backend.listDirectory.mockImplementation(
      (_rootId: number, relativePath: string) =>
        Promise.resolve(
          relativePath === ""
            ? [
                {
                  kind: "directory",
                  name: "__proto__",
                  relativePath: "__proto__",
                },
                {
                  kind: "directory",
                  name: "constructor",
                  relativePath: "constructor",
                },
              ]
            : [
                {
                  kind: "file",
                  name: `${relativePath}.md`,
                  relativePath: `${relativePath}/${relativePath}.md`,
                },
              ],
        ),
    );

    await act(async () => {
      root.render(<App />);
    });

    await clickButton("폴더 선택");
    await clickButton("▸__proto__");

    expect(host.querySelector("main")).not.toBeNull();
    expect(host.querySelector("nav")).not.toBeNull();
    expect(host.textContent).toContain("M__proto__.md");

    await clickButton("▸constructor");

    expect(host.querySelector("main")).not.toBeNull();
    expect(host.textContent).toContain("Mconstructor.md");
  });

  it("retries a nested directory after a transient read failure", async () => {
    let nestedAttempts = 0;
    backend.listDirectory.mockImplementation(
      (_rootId: number, relativePath: string) => {
        if (relativePath === "") {
          return Promise.resolve([
            {
              kind: "directory",
              name: "retry",
              relativePath: "retry",
            },
          ]);
        }

        nestedAttempts += 1;
        return nestedAttempts === 1
          ? Promise.reject(new Error("temporary directory failure"))
          : Promise.resolve([
              {
                kind: "file",
                name: "recovered.md",
                relativePath: "retry/recovered.md",
              },
            ]);
      },
    );

    await act(async () => {
      root.render(<App />);
    });

    await clickButton("폴더 선택");
    await clickButton("▸retry");

    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      "temporary directory failure",
    );

    await clickButton("▾retry");
    await clickButton("▸retry");

    expect(nestedAttempts).toBe(2);
    expect(host.textContent).toContain("Mrecovered.md");
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  it("contains a backend read rejection and recovers by selecting a good file", async () => {
    backend.readMarkdown.mockImplementation(
      (_rootId: number, relativePath: string) =>
        relativePath === "second.md"
          ? Promise.reject(new Error("simulated read failure"))
          : Promise.resolve({
              revision: "first-revision",
              text: "# Good document",
            }),
    );

    await act(async () => {
      root.render(<App />);
    });

    await clickButton("폴더 선택");
    await clickButton("Mfirst.md");
    await clickButton("Msecond.md");

    expect(host.querySelector("main")).not.toBeNull();
    expect(host.querySelector("nav")).not.toBeNull();
    expect(host.querySelector('button[aria-current="page"]')?.textContent).toBe(
      "Msecond.md",
    );
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      "문서를 열 수 없습니다: simulated read failure",
    );

    await clickButton("Mfirst.md");

    expect(host.textContent).toContain("Good document");
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  it("ignores an older file read that resolves after the current selection", async () => {
    const firstRead = deferred<{ revision: string; text: string }>();
    const secondRead = deferred<{ revision: string; text: string }>();
    backend.readMarkdown.mockImplementation(
      (_rootId: number, relativePath: string) =>
        relativePath === "first.md" ? firstRead.promise : secondRead.promise,
    );

    await act(async () => {
      root.render(<App />);
    });

    await clickButton("폴더 선택");
    await clickButton("Mfirst.md");
    await clickButton("Msecond.md");

    await act(async () => {
      secondRead.resolve({
        revision: "second-revision",
        text: "# Current second document",
      });
      await secondRead.promise;
    });

    expect(host.textContent).toContain("Current second document");
    expect(host.querySelector('button[aria-current="page"]')?.textContent).toBe(
      "Msecond.md",
    );

    await act(async () => {
      firstRead.resolve({
        revision: "first-revision",
        text: "# Stale first document",
      });
      await firstRead.promise;
    });

    expect(host.textContent).toContain("Current second document");
    expect(host.textContent).not.toContain("Stale first document");
    expect(host.querySelector('button[aria-current="page"]')?.textContent).toBe(
      "Msecond.md",
    );
  });

  it("keeps the app shell visible when the next document cannot render", async () => {
    backend.readMarkdown.mockImplementation(
      (_rootId: number, relativePath: string) =>
        Promise.resolve({
          revision: `${relativePath}-revision`,
          text:
            relativePath === "first.md"
              ? "# First document"
              : "<!-- throw-reader -->",
        }),
    );

    await act(async () => {
      root.render(<App />);
    });

    await clickButton("폴더 선택");
    await clickButton("Mfirst.md");
    await clickButton("Msecond.md");

    expect(host.querySelector("main")).not.toBeNull();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      "문서를 표시할 수 없습니다",
    );

    await clickButton("Mfirst.md");
    expect(host.textContent).toContain("First document");
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  it("keeps close-guard failures visible and prevents editing", async () => {
    windowApi.onCloseRequested.mockRejectedValue(
      new Error("simulated close listener failure"),
    );

    await act(async () => {
      root.render(<App />);
      await Promise.resolve();
    });

    await clickButton("폴더 선택");
    await clickButton("Mfirst.md");

    const editButton = Array.from(host.querySelectorAll("button")).find(
      (button) => button.textContent?.trim() === "편집",
    );
    expect(editButton?.disabled).toBe(true);
    expect(editButton?.getAttribute("aria-describedby")).toBe(
      "close-guard-description",
    );
    expect(host.textContent).toContain("simulated close listener failure");

    backend.chooseRoot.mockResolvedValueOnce(null);
    await clickButton("폴더 선택");

    expect(host.textContent).toContain("simulated close listener failure");
    expect(
      host.querySelector('textarea[aria-label="Markdown 소스 편집기"]'),
    ).toBeNull();
    expect(backend.saveMarkdown).not.toHaveBeenCalled();
  });

  it("contains a source editor failure without obscuring View or file recovery", async () => {
    sourceEditorMock.failuresRemaining = 1;
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    backend.readMarkdown.mockImplementation(
      (_rootId: number, relativePath: string) =>
        Promise.resolve({
          revision: `${relativePath}-revision`,
          text:
            relativePath === "first.md"
              ? "# Good first document"
              : "<!-- throw-editor -->\n# Reader remains available",
        }),
    );

    try {
      await act(async () => {
        root.render(<App />);
      });

      await clickButton("폴더 선택");
      await clickButton("Msecond.md");

      expect(host.querySelector("main")).not.toBeNull();
      expect(host.querySelector("nav")).not.toBeNull();
      expect(host.textContent).toContain("Reader remains available");
      expect(host.querySelector('button[aria-current="page"]')?.textContent).toBe(
        "Msecond.md",
      );

      const editorAlert = Array.from(
        host.querySelectorAll<HTMLElement>('[role="alert"]'),
      ).find((alert) =>
        alert.textContent?.includes("소스 편집기를 표시할 수 없습니다"),
      );
      expect(editorAlert).toBeDefined();
      expect(editorAlert?.closest("[hidden]")).not.toBeNull();
      expect(backend.saveMarkdown).not.toHaveBeenCalled();

      await clickButton("편집");

      expect(editorAlert?.closest("[hidden]")).toBeNull();
      expect(host.textContent).toContain("소스 편집기를 표시할 수 없습니다");
      expect(backend.saveMarkdown).not.toHaveBeenCalled();

      await clickButton("Mfirst.md");

      expect(host.textContent).toContain("Good first document");
      expect(host.textContent).not.toContain(
        "소스 편집기를 표시할 수 없습니다",
      );
      expect(host.querySelector("main")).not.toBeNull();
      expect(host.querySelector("nav")).not.toBeNull();
    } finally {
      consoleError.mockRestore();
    }
  });

  it("retries a failed source editor with the exact unsaved draft", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    backend.readMarkdown.mockResolvedValue({
      revision: "original-revision",
      text: "# Original",
    });

    try {
      await act(async () => {
        root.render(<App />);
      });

      await clickButton("폴더 선택");
      await clickButton("Mfirst.md");
      await clickButton("편집");

      sourceEditorMock.failuresRemaining = 1;
      const unsavedDraft = "<!-- throw-editor -->\n# Unsaved draft";
      await replaceSource(unsavedDraft);

      expect(host.textContent).toContain("소스 편집기를 표시할 수 없습니다");
      expect(backend.saveMarkdown).not.toHaveBeenCalled();

      await clickButton("편집기 다시 시도");

      const recoveredEditor = host.querySelector<HTMLTextAreaElement>(
        'textarea[aria-label="Markdown 소스 편집기"]',
      );
      expect(recoveredEditor?.value).toBe(unsavedDraft);
      expect(backend.saveMarkdown).not.toHaveBeenCalled();
      expect(host.textContent).not.toContain(
        "소스 편집기를 표시할 수 없습니다",
      );
    } finally {
      consoleError.mockRestore();
    }
  });

  it("recovers a failed render through Edit without autosaving", async () => {
    backend.readMarkdown.mockImplementation(
      (_rootId: number, relativePath: string) =>
        Promise.resolve({
          revision: `${relativePath}-revision`,
          text:
            relativePath === "first.md"
              ? "# First document"
              : "<!-- throw-reader -->",
        }),
    );

    await act(async () => {
      root.render(<App />);
    });

    await clickButton("폴더 선택");
    await clickButton("Msecond.md");

    expect(host.querySelector("main")).not.toBeNull();
    expect(host.querySelector("nav")).not.toBeNull();
    expect(host.textContent).toContain("second.md");
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      "문서를 표시할 수 없습니다",
    );

    await clickButton("편집");
    await replaceSource("# Recovered draft");

    const saveButton = Array.from(host.querySelectorAll("button")).find(
      (button) => button.textContent?.trim() === "저장",
    );
    expect(saveButton?.disabled).toBe(false);
    expect(backend.saveMarkdown).not.toHaveBeenCalled();

    await clickButton("보기");

    expect(host.textContent).toContain("Recovered draft");
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(backend.saveMarkdown).not.toHaveBeenCalled();

    await clickButton("저장");

    expect(backend.saveMarkdown).toHaveBeenCalledWith(
      1,
      "second.md",
      "# Recovered draft",
      "second.md-revision",
    );
  });

  it("uses the navigator language and persists a manual language change", async () => {
    setNavigatorLanguage("en-US");

    await act(async () => {
      root.render(<App />);
    });

    expect(host.textContent).toContain("Select folder");

    const languageSelect = host.querySelector("select");
    expect(languageSelect).toHaveProperty("value", "en");

    await act(async () => {
      if (languageSelect instanceof HTMLSelectElement) {
        languageSelect.value = "ko";
        languageSelect.dispatchEvent(new Event("change", { bubbles: true }));
      }
      await Promise.resolve();
    });

    expect(host.textContent).toContain("폴더 선택");
    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("ko");
    expect(document.documentElement.lang).toBe("ko");
  });

  it("prefers a persisted language over the navigator language", async () => {
    setNavigatorLanguage("en-US");
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, "ko");

    await act(async () => {
      root.render(<App />);
    });

    expect(host.textContent).toContain("폴더 선택");
    expect(host.querySelector("select")).toHaveProperty("value", "ko");
  });

  it("shows translated View and Edit modes and resets to View after a file change", async () => {
    setNavigatorLanguage("en-US");

    await act(async () => {
      root.render(<App />);
    });

    await clickButton("Select folder");
    await clickButton("Mfirst.md");
    await clickButton("Edit");

    expect(
      Array.from(host.querySelectorAll("button")).find(
        (button) => button.textContent?.trim() === "Edit",
      )?.getAttribute("aria-pressed"),
    ).toBe("true");

    await clickButton("Msecond.md");

    expect(
      Array.from(host.querySelectorAll("button")).find(
        (button) => button.textContent?.trim() === "View",
      )?.getAttribute("aria-pressed"),
    ).toBe("true");

    const languageSelect = host.querySelector("select");
    await act(async () => {
      if (languageSelect instanceof HTMLSelectElement) {
        languageSelect.value = "ko";
        languageSelect.dispatchEvent(new Event("change", { bubbles: true }));
      }
      await Promise.resolve();
    });

    expect(host.textContent).toContain("보기");
    expect(host.textContent).toContain("편집");
  });

  it("keeps mixed-line-ending documents view-only and exposes the reason accessibly", async () => {
    setNavigatorLanguage("en-US");
    backend.readMarkdown.mockResolvedValue({
      revision: "mixed-revision",
      text: "one\r\ntwo\nthree",
    });

    await act(async () => {
      root.render(<App />);
    });

    await clickButton("Select folder");
    await clickButton("Mfirst.md");

    const editButton = Array.from(host.querySelectorAll("button")).find(
      (button) => button.textContent?.trim() === "Edit",
    );
    expect(editButton?.disabled).toBe(true);
    expect(editButton?.getAttribute("aria-describedby")).toBe(
      "mixed-line-endings-description",
    );
    expect(
      host.querySelector("#mixed-line-endings-description")?.textContent,
    ).toContain("mixed line endings");
  });
});
