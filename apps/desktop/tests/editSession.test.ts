import { describe, expect, it, vi } from "vitest";
import { EditorState } from "@codemirror/state";
import {
  canLeaveDocument,
  isDocumentDirty,
  lineSeparatorFor,
} from "../src/editSession";

describe("edit session", () => {
  it("only marks a loaded changed document as dirty", () => {
    expect(isDocumentDirty(null, "")).toBe(false);
    expect(isDocumentDirty("same", "same")).toBe(false);
    expect(isDocumentDirty("before", "after")).toBe(true);
  });

  it("leaves a clean document without asking", () => {
    const confirmDiscard = vi.fn(() => false);

    expect(canLeaveDocument(false, confirmDiscard)).toBe(true);
    expect(confirmDiscard).not.toHaveBeenCalled();
  });

  it("honors the user's decision for a dirty document", () => {
    expect(canLeaveDocument(true, () => false)).toBe(false);
    expect(canLeaveDocument(true, () => true)).toBe(true);
  });

  it("keeps the document's first line-ending convention", () => {
    const windowsText = "one\r\ntwo\r\n";
    expect(lineSeparatorFor(windowsText)).toBe("\r\n");
    expect(lineSeparatorFor("one\ntwo\n")).toBe("\n");
    expect(lineSeparatorFor("one\rtwo\r")).toBe("\r");
    expect(lineSeparatorFor("one line")).toBe("\n");
    expect(lineSeparatorFor("one\r\ntwo\nthree")).toBeNull();

    const state = EditorState.create({
      doc: windowsText,
      extensions: [
        EditorState.lineSeparator.of(lineSeparatorFor(windowsText)),
      ],
    });
    const edited = state.update({
      changes: { from: 0, insert: "edited " },
    }).state;
    expect(edited.sliceDoc()).toBe(`edited ${windowsText}`);
  });
});
