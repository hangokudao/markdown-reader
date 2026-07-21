import { useEffect, useRef, type ReactNode } from "react";
import { markdown } from "@codemirror/lang-markdown";
import { Compartment, EditorState } from "@codemirror/state";
import { basicSetup, EditorView } from "codemirror";
import { lineSeparatorFor } from "./editSession";
import styles from "./App.module.css";

interface SourceEditorProps {
  initialValue: string;
  isVisible: boolean;
  onChange: (value: string) => void;
  readOnly: boolean;
}

export function SourceEditor({
  initialValue,
  isVisible,
  onChange,
  readOnly,
}: SourceEditorProps): ReactNode {
  const host = useRef<HTMLDivElement>(null);
  const onChangeRef = useRef(onChange);
  const editor = useRef<EditorView | null>(null);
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
        readOnlyCompartment.current.of(EditorView.editable.of(!readOnly)),
        EditorView.contentAttributes.of({
          "aria-label": "Markdown 소스 편집기",
        }),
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
      effects: readOnlyCompartment.current.reconfigure(
        EditorView.editable.of(!readOnly),
      ),
    });
  }, [readOnly]);

  useEffect(() => {
    if (isVisible) editor.current?.requestMeasure();
  }, [isVisible]);

  return <div className={styles.sourceEditor} ref={host} />;
}
