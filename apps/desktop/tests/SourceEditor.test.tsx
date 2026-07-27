// @vitest-environment jsdom

import { act } from "react";
import { EditorState } from "@codemirror/state";
import { EditorView } from "codemirror";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createMarkdownFormatTransaction,
  SourceEditor,
  type MarkdownFormat,
  type SourceEditorFormattingLabels,
} from "../src/SourceEditor";

const hosts: HTMLDivElement[] = [];
const formattingLabels: SourceEditorFormattingLabels = {
  bold: "굵게",
  bulletedList: "글머리 목록",
  heading: "제목",
  italic: "기울임",
  numberedList: "번호 목록",
  quote: "인용",
  toolbar: "글 서식",
};
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  hosts.splice(0).forEach((host) => host.remove());
});

describe("SourceEditor", () => {
  it("exposes familiar formatting controls and keeps the editor mounted while hidden", () => {
    const host = document.createElement("div");
    document.body.append(host);
    hosts.push(host);
    const root = createRoot(host);
    const onChange = vi.fn();

    act(() => {
      root.render(
        <SourceEditor
          ariaLabel="Markdown 소스 편집기"
          formattingLabels={formattingLabels}
          initialValue={"# Document\r\n"}
          isVisible
          onChange={onChange}
          readOnly={false}
        />,
      );
    });

    const textbox = host.querySelector<HTMLElement>(
      '[role="textbox"][aria-label="Markdown 소스 편집기"]',
    );
    expect(textbox).not.toBeNull();
    expect(
      host.querySelector('[role="toolbar"][aria-label="글 서식"]'),
    ).not.toBeNull();
    expect(
      Array.from(host.querySelectorAll("button")).map(
        (button) => button.textContent,
      ),
    ).toEqual([
      "제목",
      "굵게",
      "기울임",
      "글머리 목록",
      "번호 목록",
      "인용",
    ]);

    const boldButton = Array.from(host.querySelectorAll("button")).find(
      (button) => button.textContent === "굵게",
    );
    const view = textbox ? EditorView.findFromDOM(textbox) : null;
    expect(view).not.toBeNull();
    act(() => view?.dispatch({ selection: { anchor: 2, head: 10 } }));
    const mouseDown = new MouseEvent("mousedown", {
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      expect(boldButton?.dispatchEvent(mouseDown)).toBe(false);
      boldButton?.click();
    });
    expect(view?.state.sliceDoc()).toBe("# **Document**\r\n");
    expect(
      view?.state.sliceDoc(
        view.state.selection.main.from,
        view.state.selection.main.to,
      ),
    ).toBe("Document");
    expect(onChange).toHaveBeenLastCalledWith("# **Document**\r\n");

    act(() => {
      textbox?.dispatchEvent(
        new KeyboardEvent("keydown", {
          bubbles: true,
          cancelable: true,
          code: "KeyZ",
          ctrlKey: true,
          key: "z",
        }),
      );
    });
    expect(view?.state.sliceDoc()).toBe("# Document\r\n");
    expect(onChange).toHaveBeenLastCalledWith("# Document\r\n");

    act(() => boldButton?.click());
    expect(view?.state.sliceDoc()).toBe("# **Document**\r\n");
    const changeCountBeforeReadOnly = onChange.mock.calls.length;

    act(() => {
      root.render(
        <SourceEditor
          ariaLabel="Markdown source editor"
          formattingLabels={{
            ...formattingLabels,
            toolbar: "Text formatting",
          }}
          initialValue={"ignored replacement"}
          isVisible={false}
          onChange={onChange}
          readOnly
        />,
      );
    });

    expect(
      host.querySelector('[role="textbox"][aria-label="Markdown source editor"]'),
    ).toBe(textbox);
    expect(
      Array.from(host.querySelectorAll("button")).every(
        (button) => button.disabled,
      ),
    ).toBe(true);
    expect(textbox?.getAttribute("aria-readonly")).toBe("true");

    act(() => {
      textbox?.dispatchEvent(
        new KeyboardEvent("keydown", {
          bubbles: true,
          cancelable: true,
          code: "KeyZ",
          ctrlKey: true,
          key: "z",
        }),
      );
    });
    expect(view?.state.sliceDoc()).toBe("# **Document**\r\n");
    expect(onChange).toHaveBeenCalledTimes(changeCountBeforeReadOnly);

    act(() => root.unmount());
  });

  it("wraps selected text with bold or italic markers", () => {
    const boldState = applyFormat("plain text", 0, 5, "bold");
    expect(boldState.doc.toString()).toBe("**plain** text");
    expect(
      boldState.sliceDoc(
        boldState.selection.main.from,
        boldState.selection.main.to,
      ),
    ).toBe("plain");

    const italicState = applyFormat("plain text", 6, 10, "italic");
    expect(italicState.doc.toString()).toBe("plain *text*");
    expect(
      italicState.sliceDoc(
        italicState.selection.main.from,
        italicState.selection.main.to,
      ),
    ).toBe("text");
  });

  it("inserts an editable marker pair when no text is selected", () => {
    const state = applyFormat("text", 4, 4, "bold");
    expect(state.doc.toString()).toBe("text****");
    expect(state.selection.main.from).toBe(6);
    expect(state.selection.main.empty).toBe(true);
  });

  it.each([
    ["heading", "## "],
    ["bulletedList", "- "],
    ["numberedList", "1. "],
    ["quote", "> "],
  ] as const)("starts %s formatting on an empty line", (format, expected) => {
    const state = applyFormat("", 0, 0, format);
    expect(state.doc.toString()).toBe(expected);
    expect(state.selection.main.anchor).toBe(expected.length);
    expect(state.selection.main.empty).toBe(true);
  });

  it("keeps a collapsed caret collapsed when formatting its line", () => {
    const state = applyFormat("Hello", 2, 2, "heading");
    expect(state.doc.toString()).toBe("## Hello");
    expect(state.selection.main.anchor).toBe(5);
    expect(state.selection.main.empty).toBe(true);
  });

  it("toggles headings across the selected lines", () => {
    const headingState = applyFormat("First\nSecond", 0, 12, "heading");
    expect(headingState.doc.toString()).toBe("## First\n## Second");

    const plainState = headingState.update(
      createMarkdownFormatTransaction(headingState, "heading"),
    ).state;
    expect(plainState.doc.toString()).toBe("First\nSecond");
  });

  it.each([
    ["bulletedList", "- One\n- Two"],
    ["numberedList", "1. One\n2. Two"],
    ["quote", "> One\n> Two"],
  ] as const)("formats selected lines as %s", (format, expected) => {
    const state = applyFormat("One\nTwo", 0, 7, format);
    expect(state.doc.toString()).toBe(expected);
  });

  it.each([
    ["heading", "# One\nTwo", "# One\n## Two"],
    ["bulletedList", "- One\nTwo", "- One\n- Two"],
    ["numberedList", "4. One\nTwo", "1. One\n2. Two"],
    ["quote", "> One\nTwo", "> One\n> Two"],
  ] as const)(
    "normalizes mixed %s lines without duplicate prefixes",
    (format, doc, expected) => {
      const state = applyFormat(doc, 0, doc.length, format);
      expect(state.doc.toString()).toBe(expected);
    },
  );

  it.each([
    ["heading", "## One\r\n## Two"],
    ["bold", "**One\r\nTwo**"],
    ["italic", "*One\r\nTwo*"],
    ["bulletedList", "- One\r\n- Two"],
    ["numberedList", "1. One\r\n2. Two"],
    ["quote", "> One\r\n> Two"],
  ] as const)(
    "keeps CRLF output and valid selection coordinates for %s",
    (format, expected) => {
      const state = applyFormat("One\r\nTwo", 0, 7, format, "\r\n");
      expect(state.sliceDoc()).toBe(expected);
      expect(state.selection.main.to).toBeLessThanOrEqual(state.doc.length);
      if (format === "bold" || format === "italic") {
        expect(
          state.sliceDoc(
            state.selection.main.from,
            state.selection.main.to,
          ),
        ).toBe("One\r\nTwo");
      }
    },
  );

  it.each(["bold", "italic"] as const)(
    "toggles %s markers off on a repeated action",
    (format) => {
      const formatted = applyFormat("word", 0, 4, format);
      const plain = formatted.update(
        createMarkdownFormatTransaction(formatted, format),
      ).state;
      expect(plain.doc.toString()).toBe("word");
      expect(plain.sliceDoc(plain.selection.main.from, plain.selection.main.to))
        .toBe("word");
    },
  );

  it("toggles an empty bold marker pair off", () => {
    const formatted = applyFormat("text", 4, 4, "bold");
    const plain = formatted.update(
      createMarkdownFormatTransaction(formatted, "bold"),
    ).state;
    expect(plain.doc.toString()).toBe("text");
    expect(plain.selection.main.anchor).toBe(4);
  });

  it("keeps boundary whitespace outside inline markers", () => {
    const state = applyFormat(" word ", 0, 6, "bold");
    expect(state.doc.toString()).toBe(" **word** ");
    expect(state.sliceDoc(state.selection.main.from, state.selection.main.to))
      .toBe("word");
  });

  it("formats separate paragraphs as separate inline spans", () => {
    const state = applyFormat("First\n\nSecond", 0, 13, "italic");
    expect(state.doc.toString()).toBe("*First*\n\n*Second*");
  });

  it("preserves a backward selection direction", () => {
    const state = applyFormat("word", 4, 0, "bold");
    expect(state.selection.main.anchor).toBe(6);
    expect(state.selection.main.head).toBe(2);
  });

  it("toggles italic and bold independently when they are combined", () => {
    const bold = applyFormat("word", 0, 4, "bold");
    const boldItalic = bold.update(
      createMarkdownFormatTransaction(bold, "italic"),
    ).state;
    expect(boldItalic.doc.toString()).toBe("***word***");
    const boldAgain = boldItalic.update(
      createMarkdownFormatTransaction(boldItalic, "italic"),
    ).state;
    expect(boldAgain.doc.toString()).toBe("**word**");

    const italic = applyFormat("word", 0, 4, "italic");
    const italicBold = italic.update(
      createMarkdownFormatTransaction(italic, "bold"),
    ).state;
    expect(italicBold.doc.toString()).toBe("***word***");
    const italicAgain = italicBold.update(
      createMarkdownFormatTransaction(italicBold, "bold"),
    ).state;
    expect(italicAgain.doc.toString()).toBe("*word*");
  });

  it.each([
    ["\n", "First\n \nSecond", "*First*\n \n*Second*", 14],
    ["\r\n", "First\r\n\t\r\nSecond", "*First*\r\n\t\r\n*Second*", 14],
    ["\r", "First\r\rSecond", "*First*\r\r*Second*", 13],
  ] as const)(
    "treats whitespace-only %j lines as paragraph boundaries",
    (lineSeparator, doc, expected, head) => {
      const state = applyFormat(doc, 0, head, "italic", lineSeparator);
      expect(state.sliceDoc()).toBe(expected);
    },
  );

  it.each([
    ["bulletedList", "* One\nTwo", "* One\n- Two"],
    ["bulletedList", "+ One\nTwo", "+ One\n- Two"],
    ["numberedList", "1) One\nTwo", "1. One\n2. Two"],
    ["quote", ">One\nTwo", ">One\n> Two"],
  ] as const)(
    "recognizes alternate %s prefixes without nesting them",
    (format, doc, expected) => {
      const state = applyFormat(doc, 0, doc.length, format);
      expect(state.doc.toString()).toBe(expected);
    },
  );

  it.each([
    ["bulletedList", "* One", "One"],
    ["bulletedList", "+ One", "One"],
    ["numberedList", "1) One", "One"],
    ["quote", ">One", "One"],
  ] as const)(
    "toggles alternate %s prefixes off",
    (format, doc, expected) => {
      const state = applyFormat(doc, 0, doc.length, format);
      expect(state.doc.toString()).toBe(expected);
    },
  );

  it.each(["bold", "italic"] as const)(
    "does not create a document change for whitespace-only %s selections",
    (format) => {
      const state = EditorState.create({
        doc: "a b",
        selection: { anchor: 2, head: 1 },
      });
      const transaction = state.update(
        createMarkdownFormatTransaction(state, format),
      );
      expect(transaction.docChanged).toBe(false);
      expect(transaction.state.selection.eq(state.selection)).toBe(true);
    },
  );
});

function applyFormat(
  doc: string,
  anchor: number,
  head: number,
  format: MarkdownFormat,
  lineSeparator = "\n",
): EditorState {
  const state = EditorState.create({
    doc,
    extensions: [EditorState.lineSeparator.of(lineSeparator)],
    selection: { anchor, head },
  });
  return state.update(createMarkdownFormatTransaction(state, format)).state;
}
