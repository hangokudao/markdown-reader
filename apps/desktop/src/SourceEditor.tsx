import { useEffect, useRef, type ReactNode } from "react";
import { markdown } from "@codemirror/lang-markdown";
import {
  Compartment,
  EditorSelection,
  EditorState,
  type ChangeSet,
  type ChangeSpec,
  type SelectionRange,
  type TransactionSpec,
} from "@codemirror/state";
import { basicSetup, EditorView } from "codemirror";
import { lineSeparatorFor } from "./editSession";
import styles from "./App.module.css";

export type MarkdownFormat =
  | "heading"
  | "bold"
  | "italic"
  | "bulletedList"
  | "numberedList"
  | "quote";

export interface SourceEditorFormattingLabels {
  bold: string;
  bulletedList: string;
  heading: string;
  italic: string;
  numberedList: string;
  quote: string;
  toolbar: string;
}

interface SourceEditorProps {
  ariaLabel?: string;
  formattingLabels: SourceEditorFormattingLabels;
  initialValue: string;
  isVisible: boolean;
  onChange: (value: string) => void;
  readOnly: boolean;
}

type LineFormat = Exclude<MarkdownFormat, "bold" | "italic">;

interface PrefixSpan {
  from: number;
  to: number;
}

function indentationLength(text: string): number {
  return text.match(/^[\t ]*/)?.[0].length ?? 0;
}

function linePrefix(text: string, format: LineFormat): PrefixSpan | null {
  const indentation = indentationLength(text);
  const content = text.slice(indentation);
  const match =
    format === "heading"
      ? content.match(/^#{1,6}(?:[\t ]+|$)/)
      : format === "bulletedList"
        ? content.match(/^[-*+](?:[\t ]+|$)/)
        : format === "numberedList"
          ? content.match(/^\d+[.)](?:[\t ]+|$)/)
          : content.match(/^>[\t ]*/);

  return match
    ? { from: indentation, to: indentation + match[0].length }
    : null;
}

function markerFor(format: LineFormat, itemNumber: number): string {
  if (format === "heading") return "## ";
  if (format === "bulletedList") return "- ";
  if (format === "numberedList") return `${itemNumber}. `;
  return "> ";
}

function directedRange(
  original: SelectionRange,
  from: number,
  to: number,
): SelectionRange {
  return original.anchor <= original.head
    ? EditorSelection.range(from, to)
    : EditorSelection.range(to, from);
}

function selectionWithMain(
  state: EditorState,
  changes: ChangeSet,
  main: SelectionRange,
): EditorSelection {
  const mapped = state.selection.map(changes);
  const ranges = [...mapped.ranges];
  ranges[mapped.mainIndex] = main;
  return EditorSelection.create(ranges, mapped.mainIndex);
}

function lineTransaction(
  state: EditorState,
  format: LineFormat,
): TransactionSpec {
  const selection = state.selection.main;
  const lastSelectedPosition =
    selection.to > selection.from ? selection.to - 1 : selection.to;
  const firstLine = state.doc.lineAt(selection.from);
  const lastLine = state.doc.lineAt(lastSelectedPosition);
  const lines = Array.from(
    { length: lastLine.number - firstLine.number + 1 },
    (_, index) => state.doc.line(firstLine.number + index),
  );
  const nonEmptyLines = lines.filter((line) => line.text.trim().length > 0);
  const formatBlankLines = selection.empty || nonEmptyLines.length === 0;
  const removePrefix =
    nonEmptyLines.length > 0 &&
    nonEmptyLines.every((line) => linePrefix(line.text, format) !== null);
  const changeSpecs: ChangeSpec[] = [];
  let itemNumber = 1;

  for (const line of lines) {
    const isBlank = line.text.trim().length === 0;
    if (isBlank && !formatBlankLines) continue;

    const prefix = linePrefix(line.text, format);
    if (removePrefix) {
      if (prefix) {
        changeSpecs.push({
          from: line.from + prefix.from,
          to: line.from + prefix.to,
        });
      }
      continue;
    }

    const marker = markerFor(format, itemNumber);
    if (format === "numberedList") itemNumber += 1;
    if (prefix) {
      if (
        format === "numberedList" &&
        line.text.slice(prefix.from, prefix.to) !== marker
      ) {
        changeSpecs.push({
          from: line.from + prefix.from,
          insert: marker,
          to: line.from + prefix.to,
        });
      }
      continue;
    }

    const insertAt = line.from + indentationLength(line.text);
    changeSpecs.push({ from: insertAt, insert: marker });
  }

  const changes = state.changes(changeSpecs);
  let main: SelectionRange;
  if (selection.empty) {
    const line = lines[0]!;
    const insertedOnBlankLine =
      line.text.trim().length === 0 &&
      linePrefix(line.text, format) === null &&
      !removePrefix;
    const cursor = insertedOnBlankLine
      ? line.from +
        indentationLength(line.text) +
        markerFor(format, 1).length
      : changes.mapPos(selection.head, 1);
    main = EditorSelection.cursor(cursor);
  } else {
    const mappedAnchor = changes.mapPos(
      selection.anchor,
      selection.anchor === selection.from ? -1 : 1,
    );
    const mappedHead = changes.mapPos(
      selection.head,
      selection.head === selection.from ? -1 : 1,
    );
    main = EditorSelection.range(mappedAnchor, mappedHead);
  }

  return {
    changes,
    scrollIntoView: true,
    selection: selectionWithMain(state, changes, main),
    userEvent: "input.format",
  };
}

function isWrapped(text: string, marker: string): boolean {
  if (marker === "*") {
    const leading = text.match(/^\*+/)?.[0].length ?? 0;
    const trailing = text.match(/\*+$/)?.[0].length ?? 0;
    return leading % 2 === 1 && trailing % 2 === 1;
  }

  if (
    text.length < marker.length * 2 ||
    !text.startsWith(marker) ||
    !text.endsWith(marker)
  ) {
    return false;
  }
  return true;
}

function hasSurroundingMarkers(
  state: EditorState,
  selection: SelectionRange,
  marker: string,
): boolean {
  if (marker === "*") {
    let leading = 0;
    for (
      let position = selection.from - 1;
      position >= 0 && state.sliceDoc(position, position + 1) === "*";
      position -= 1
    ) {
      leading += 1;
    }
    let trailing = 0;
    for (
      let position = selection.to;
      position < state.doc.length &&
      state.sliceDoc(position, position + 1) === "*";
      position += 1
    ) {
      trailing += 1;
    }
    return leading % 2 === 1 && trailing % 2 === 1;
  }

  const markerFrom = selection.from - marker.length;
  const markerTo = selection.to + marker.length;
  if (
    markerFrom < 0 ||
    markerTo > state.doc.length ||
    state.sliceDoc(markerFrom, selection.from) !== marker ||
    state.sliceDoc(selection.to, markerTo) !== marker
  ) {
    return false;
  }

  return true;
}

interface InlineTransform {
  selectionFrom: number;
  selectionTo: number;
  text: string;
}

interface InlineBlock {
  core: string;
  leading: string;
  trailing: string;
}

function transformInlineSelection(
  state: EditorState,
  selectedText: string,
  marker: string,
): InlineTransform {
  const lineBreakPattern = state.lineBreak.replace(
    /[.*+?^${}()|[\]\\]/g,
    "\\$&",
  );
  const parts = selectedText.split(
    new RegExp(`(${lineBreakPattern}[\\t ]*${lineBreakPattern})`),
  );
  const blocks: Array<InlineBlock | null> = parts.map((part, index) => {
    if (index % 2 === 1) return null;
    const match = part.match(/^(\s*)([\s\S]*?\S)(\s*)$/);
    const leading = match?.[1];
    const core = match?.[2];
    const trailing = match?.[3];
    return leading !== undefined && core !== undefined && trailing !== undefined
      ? { core, leading, trailing }
      : null;
  });
  const contentBlocks = blocks.filter(
    (block): block is InlineBlock => block !== null,
  );
  if (contentBlocks.length === 0) {
    const length = state.toText(selectedText).length;
    return { selectionFrom: 0, selectionTo: length, text: selectedText };
  }

  const removeMarkers = contentBlocks.every((block) =>
    isWrapped(block.core, marker),
  );
  const transformed = parts.map((part, index) => {
    const block = blocks[index] ?? null;
    if (block === null) return part;
    if (removeMarkers) {
      const core = block.core.slice(marker.length, -marker.length);
      return `${block.leading}${core}${block.trailing}`;
    }
    if (isWrapped(block.core, marker)) return part;
    return `${block.leading}${marker}${block.core}${marker}${block.trailing}`;
  });
  const text = transformed.join("");

  if (parts.length === 1) {
    const block = contentBlocks[0]!;
    const core = removeMarkers
      ? block.core.slice(marker.length, -marker.length)
      : block.core;
    const selectionFrom =
      state.toText(block.leading).length + (removeMarkers ? 0 : marker.length);
    return {
      selectionFrom,
      selectionTo: selectionFrom + state.toText(core).length,
      text,
    };
  }

  return {
    selectionFrom: 0,
    selectionTo: state.toText(text).length,
    text,
  };
}

export function createMarkdownFormatTransaction(
  state: EditorState,
  format: MarkdownFormat,
): TransactionSpec {
  if (format !== "bold" && format !== "italic") {
    return lineTransaction(state, format);
  }

  const selection = state.selection.main;
  const marker = format === "bold" ? "**" : "*";
  if (hasSurroundingMarkers(state, selection, marker)) {
    const markerFrom = selection.from - marker.length;
    const changes = state.changes([
      { from: markerFrom, to: selection.from },
      {
        from: selection.to,
        to: selection.to + marker.length,
      },
    ]);
    const main = directedRange(
      selection,
      markerFrom,
      markerFrom + (selection.to - selection.from),
    );
    return {
      changes,
      scrollIntoView: true,
      selection: selectionWithMain(state, changes, main),
      userEvent: "input.format",
    };
  }

  if (selection.empty) {
    const insert = `${marker}${marker}`;
    const changes = state.changes({ from: selection.from, insert });
    const main = EditorSelection.cursor(selection.from + marker.length);
    return {
      changes,
      scrollIntoView: true,
      selection: selectionWithMain(state, changes, main),
      userEvent: "input.format",
    };
  }

  const selectedText = state.sliceDoc(selection.from, selection.to);
  const transformed = transformInlineSelection(state, selectedText, marker);
  if (transformed.text === selectedText) {
    return { scrollIntoView: true };
  }
  const insert = state.toText(transformed.text);
  const changes = state.changes({
    from: selection.from,
    insert,
    to: selection.to,
  });
  const main = directedRange(
    selection,
    selection.from + transformed.selectionFrom,
    selection.from + transformed.selectionTo,
  );

  return {
    changes,
    scrollIntoView: true,
    selection: selectionWithMain(state, changes, main),
    userEvent: "input.format",
  };
}

export function SourceEditor({
  ariaLabel = "Markdown 소스 편집기",
  formattingLabels,
  initialValue,
  isVisible,
  onChange,
  readOnly,
}: SourceEditorProps): ReactNode {
  const host = useRef<HTMLDivElement>(null);
  const onChangeRef = useRef(onChange);
  const editor = useRef<EditorView | null>(null);
  const ariaLabelCompartment = useRef(new Compartment());
  const readOnlyCompartment = useRef(new Compartment());
  onChangeRef.current = onChange;

  useEffect(() => {
    if (host.current === null) return;

    const view = new EditorView({
      doc: initialValue,
      parent: host.current,
      extensions: [
        basicSetup,
        markdown(),
        EditorState.lineSeparator.of(lineSeparatorFor(initialValue) ?? "\n"),
        readOnlyCompartment.current.of([
          EditorView.editable.of(!readOnly),
          EditorState.readOnly.of(readOnly),
        ]),
        ariaLabelCompartment.current.of(
          EditorView.contentAttributes.of({ "aria-label": ariaLabel }),
        ),
        EditorView.lineWrapping,
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current(update.state.sliceDoc());
          }
        }),
      ],
    });
    editor.current = view;

    return () => {
      editor.current = null;
      view.destroy();
    };
  }, []);

  useEffect(() => {
    const view = editor.current;
    if (view === null) return;
    view.dispatch({
      effects: ariaLabelCompartment.current.reconfigure(
        EditorView.contentAttributes.of({ "aria-label": ariaLabel }),
      ),
    });
  }, [ariaLabel]);

  useEffect(() => {
    const view = editor.current;
    if (view === null) return;
    view.dispatch({
      effects: readOnlyCompartment.current.reconfigure([
        EditorView.editable.of(!readOnly),
        EditorState.readOnly.of(readOnly),
      ]),
    });
  }, [readOnly]);

  useEffect(() => {
    if (isVisible) editor.current?.requestMeasure();
  }, [isVisible]);

  function applyFormat(format: MarkdownFormat): void {
    const view = editor.current;
    if (view === null || readOnly) return;
    view.dispatch(createMarkdownFormatTransaction(view.state, format));
    view.focus();
  }

  const formats: Array<{ format: MarkdownFormat; label: string }> = [
    { format: "heading", label: formattingLabels.heading },
    { format: "bold", label: formattingLabels.bold },
    { format: "italic", label: formattingLabels.italic },
    { format: "bulletedList", label: formattingLabels.bulletedList },
    { format: "numberedList", label: formattingLabels.numberedList },
    { format: "quote", label: formattingLabels.quote },
  ];

  return (
    <div className={styles.sourceEditorShell}>
      <div
        aria-label={formattingLabels.toolbar}
        className={styles.formatToolbar}
        role="toolbar"
      >
        {formats.map(({ format, label }) => (
          <button
            className={styles.formatButton}
            disabled={readOnly}
            key={format}
            onClick={() => applyFormat(format)}
            onMouseDown={(event) => event.preventDefault()}
            type="button"
          >
            {label}
          </button>
        ))}
      </div>
      <div className={styles.sourceEditor} ref={host} />
    </div>
  );
}
