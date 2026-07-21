import { useEffect, useRef, useState, type ReactNode } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { MarkdownReader } from "@markdown-reader/reader";
import {
  chooseRoot,
  listDirectory,
  readMarkdown,
  saveMarkdown,
  type FileSystemEntry,
  type RootInfo,
} from "./backend";
import {
  canLeaveDocument,
  DISCARD_CHANGES_MESSAGE,
  isDocumentDirty,
  lineSeparatorFor,
} from "./editSession";
import { runWithFolderSelectionLock } from "./folderSelectionLock";
import { SourceEditor } from "./SourceEditor";
import styles from "./App.module.css";

type DirectoryStatus = "idle" | "loading" | "loaded" | "error";

interface DirectoryState {
  entries: FileSystemEntry[];
  error: string | null;
  status: DirectoryStatus;
}

type DirectoryMap = Record<string, DirectoryState>;

const emptyDirectoryState: DirectoryState = {
  entries: [],
  error: null,
  status: "idle",
};

function messageFromError(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  return "알 수 없는 오류가 발생했습니다.";
}

interface TreeProps {
  directories: DirectoryMap;
  onFileOpen: (relativePath: string) => void;
  onToggleDirectory: (relativePath: string) => void;
  openDirectories: ReadonlySet<string>;
  selectedFile: string | null;
}

function FileTree({
  directories,
  onFileOpen,
  onToggleDirectory,
  openDirectories,
  selectedFile,
}: TreeProps): ReactNode {
  const rootState = directories[""] ?? emptyDirectoryState;

  if (rootState.status === "loading") {
    return <p className={styles.treeStatus}>폴더를 읽는 중…</p>;
  }

  if (rootState.status === "error") {
    return (
      <p className={styles.treeError} role="alert">
        {rootState.error}
      </p>
    );
  }

  if (rootState.status === "loaded" && rootState.entries.length === 0) {
    return (
      <p className={styles.treeStatus}>
        이 폴더에 Markdown 파일이나 하위 폴더가 없습니다.
      </p>
    );
  }

  return (
    <ul className={styles.treeRoot}>
      {rootState.entries.map((entry) => (
        <TreeEntry
          directories={directories}
          entry={entry}
          key={entry.relativePath}
          level={0}
          onFileOpen={onFileOpen}
          onToggleDirectory={onToggleDirectory}
          openDirectories={openDirectories}
          selectedFile={selectedFile}
        />
      ))}
    </ul>
  );
}

interface TreeEntryProps extends TreeProps {
  entry: FileSystemEntry;
  level: number;
}

function TreeEntry({
  directories,
  entry,
  level,
  onFileOpen,
  onToggleDirectory,
  openDirectories,
  selectedFile,
}: TreeEntryProps): ReactNode {
  const paddingLeft = `${0.75 + level * 1.1}rem`;

  if (entry.kind === "file") {
    const isSelected = selectedFile === entry.relativePath;
    return (
      <li>
        <button
          aria-current={isSelected ? "page" : undefined}
          className={styles.treeButton}
          onClick={() => onFileOpen(entry.relativePath)}
          style={{ paddingLeft }}
          type="button"
        >
          <span aria-hidden="true" className={styles.fileMarker}>
            M
          </span>
          <span className={styles.entryName}>{entry.name}</span>
        </button>
      </li>
    );
  }

  const isOpen = openDirectories.has(entry.relativePath);
  const directory = directories[entry.relativePath] ?? emptyDirectoryState;

  return (
    <li>
      <button
        aria-expanded={isOpen}
        className={styles.treeButton}
        onClick={() => onToggleDirectory(entry.relativePath)}
        style={{ paddingLeft }}
        type="button"
      >
        <span aria-hidden="true" className={styles.disclosure}>
          {isOpen ? "▾" : "▸"}
        </span>
        <span className={styles.entryName}>{entry.name}</span>
      </button>

      {isOpen ? (
        <ul className={styles.treeGroup}>
          {directory.status === "loading" ? (
            <li className={styles.nestedStatus}>읽는 중…</li>
          ) : null}
          {directory.status === "error" ? (
            <li className={styles.nestedError} role="alert">
              {directory.error}
            </li>
          ) : null}
          {directory.status === "loaded" && directory.entries.length === 0 ? (
            <li className={styles.nestedStatus}>비어 있음</li>
          ) : null}
          {directory.entries.map((child) => (
            <TreeEntry
              directories={directories}
              entry={child}
              key={child.relativePath}
              level={level + 1}
              onFileOpen={onFileOpen}
              onToggleDirectory={onToggleDirectory}
              openDirectories={openDirectories}
              selectedFile={selectedFile}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export function App(): ReactNode {
  const [root, setRootInfo] = useState<RootInfo | null>(null);
  const [directories, setDirectories] = useState<DirectoryMap>({});
  const [openDirectories, setOpenDirectories] = useState<Set<string>>(
    new Set(),
  );
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [savedMarkdown, setSavedMarkdown] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [revision, setRevision] = useState<string | null>(null);
  const [mode, setMode] = useState<"read" | "source">("read");
  const [documentError, setDocumentError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isDocumentLoading, setIsDocumentLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isFolderChoosing, setIsFolderChoosing] = useState(false);
  const [folderError, setFolderError] = useState<string | null>(null);
  const rootGeneration = useRef(0);
  const documentRequest = useRef(0);
  const folderSelectionLock = useRef({ current: false });
  const documentTransition = useRef(false);
  const saving = useRef(false);
  const dirty = isDocumentDirty(savedMarkdown, draft);
  const canEdit =
    savedMarkdown !== null && lineSeparatorFor(savedMarkdown) !== null;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;

    void getCurrentWindow()
      .onCloseRequested((event) => {
        if (saving.current || documentTransition.current) {
          event.preventDefault();
          return;
        }
        if (
          dirtyRef.current &&
          !window.confirm(DISCARD_CHANGES_MESSAGE)
        ) {
          event.preventDefault();
        }
      })
      .then((stopListening) => {
        if (disposed) stopListening();
        else unlisten = stopListening;
      })
      .catch((error: unknown) => {
        if (!disposed) {
          setFolderError(
            `창 닫기 보호를 시작할 수 없습니다: ${messageFromError(error)}`,
          );
        }
      });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  function confirmLeavingDocument(): boolean {
    return canLeaveDocument(dirty, () =>
      window.confirm(DISCARD_CHANGES_MESSAGE),
    );
  }

  async function loadDirectory(
    rootId: number,
    relativePath: string,
    generation: number,
  ): Promise<void> {
    setDirectories((current) => ({
      ...current,
      [relativePath]: {
        entries: current[relativePath]?.entries ?? [],
        error: null,
        status: "loading",
      },
    }));

    try {
      const entries = await listDirectory(rootId, relativePath);
      if (generation !== rootGeneration.current) return;

      setDirectories((current) => ({
        ...current,
        [relativePath]: { entries, error: null, status: "loaded" },
      }));
    } catch (error) {
      if (generation !== rootGeneration.current) return;

      setDirectories((current) => ({
        ...current,
        [relativePath]: {
          entries: [],
          error: messageFromError(error),
          status: "error",
        },
      }));
    }
  }

  async function chooseFolder(): Promise<void> {
    if (
      saving.current ||
      documentTransition.current ||
      isDocumentLoading ||
      !confirmLeavingDocument()
    ) {
      return;
    }

    await runWithFolderSelectionLock(folderSelectionLock.current, async () => {
      let transitionReleased = false;
      documentTransition.current = true;
      documentRequest.current += 1;
      setIsFolderChoosing(true);
      setFolderError(null);

      try {
        const nextRoot = await chooseRoot();
        if (nextRoot === null) return;

        const generation = rootGeneration.current + 1;
        rootGeneration.current = generation;

        documentRequest.current += 1;
        setRootInfo(nextRoot);
        setDirectories({});
        setOpenDirectories(new Set());
        setSelectedFile(null);
        setSavedMarkdown(null);
        setDraft("");
        setRevision(null);
        setMode("read");
        setDocumentError(null);
        setSaveError(null);
        setIsDocumentLoading(false);
        documentTransition.current = false;
        setIsFolderChoosing(false);
        transitionReleased = true;
        void loadDirectory(nextRoot.rootId, "", generation);
      } catch (error) {
        setFolderError(messageFromError(error));
      } finally {
        if (!transitionReleased) {
          documentTransition.current = false;
          setIsFolderChoosing(false);
        }
      }
    });
  }

  function toggleDirectory(relativePath: string): void {
    if (documentTransition.current || root === null) return;
    const isOpen = openDirectories.has(relativePath);

    setOpenDirectories((current) => {
      const next = new Set(current);
      if (isOpen) next.delete(relativePath);
      else next.add(relativePath);
      return next;
    });

    const directory = directories[relativePath];
    if (!isOpen && (directory === undefined || directory.status === "idle")) {
      void loadDirectory(root.rootId, relativePath, rootGeneration.current);
    }
  }

  async function openFile(relativePath: string): Promise<void> {
    if (
      saving.current ||
      documentTransition.current ||
      root === null ||
      !confirmLeavingDocument()
    ) {
      return;
    }

    const request = documentRequest.current + 1;
    documentRequest.current = request;
    setSelectedFile(relativePath);
    setSavedMarkdown(null);
    setDraft("");
    setRevision(null);
    setMode("read");
    setDocumentError(null);
    setSaveError(null);
    setIsDocumentLoading(true);

    try {
      const document = await readMarkdown(root.rootId, relativePath);
      if (request !== documentRequest.current) return;
      setSavedMarkdown(document.text);
      setDraft(document.text);
      setRevision(document.revision);
    } catch (error) {
      if (request !== documentRequest.current) return;
      setDocumentError(messageFromError(error));
    } finally {
      if (request === documentRequest.current) {
        setIsDocumentLoading(false);
      }
    }
  }

  async function saveDocument(): Promise<void> {
    if (
      saving.current ||
      documentTransition.current ||
      !dirty ||
      root === null ||
      selectedFile === null ||
      revision === null
    ) {
      return;
    }

    const request = documentRequest.current;
    const rootId = root.rootId;
    const path = selectedFile;
    const text = draft;
    saving.current = true;
    setIsSaving(true);
    setSaveError(null);

    try {
      const result = await saveMarkdown(rootId, path, text, revision);
      if (request !== documentRequest.current || path !== selectedFile) return;
      setSavedMarkdown(text);
      setRevision(result.revision);
    } catch (error) {
      if (request !== documentRequest.current || path !== selectedFile) return;
      setSaveError(messageFromError(error));
    } finally {
      saving.current = false;
      if (request === documentRequest.current && path === selectedFile) {
        setIsSaving(false);
      }
    }
  }

  useEffect(() => {
    function handleSaveShortcut(event: KeyboardEvent): void {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === "s"
      ) {
        event.preventDefault();
        void saveDocument();
      }
    }

    window.addEventListener("keydown", handleSaveShortcut);
    return () => window.removeEventListener("keydown", handleSaveShortcut);
  });

  return (
    <main className={styles.appShell}>
      <aside className={styles.sidebar}>
        <header className={styles.sidebarHeader}>
          <div className={styles.rootSummary}>
            <strong className={styles.rootName}>
              {root?.name ?? "폴더를 선택하세요"}
            </strong>
            {root ? (
              <span className={styles.rootPath} title={root.displayPath}>
                {root.displayPath}
              </span>
            ) : (
              <span className={styles.rootPath}>
                .md와 .markdown 파일만 표시합니다.
              </span>
            )}
          </div>
          <button
            aria-busy={isFolderChoosing || undefined}
            className={styles.folderButton}
            disabled={isFolderChoosing || isSaving || isDocumentLoading}
            onClick={() => void chooseFolder()}
            type="button"
          >
            {isFolderChoosing ? "선택 중…" : "폴더 선택"}
          </button>
          {folderError ? (
            <p className={styles.folderError} role="alert">
              {folderError}
            </p>
          ) : null}
        </header>

        <nav
          aria-label="Markdown 파일"
          className={styles.fileNavigation}
          inert={isFolderChoosing ? true : undefined}
        >
          {root !== null || directories[""]?.status === "error" ? (
            <FileTree
              directories={directories}
              onFileOpen={(relativePath) => void openFile(relativePath)}
              onToggleDirectory={toggleDirectory}
              openDirectories={openDirectories}
              selectedFile={selectedFile}
            />
          ) : (
            <p className={styles.treeStatus}>
              위 버튼으로 읽을 폴더를 선택하세요.
            </p>
          )}
        </nav>
      </aside>

      <section
        aria-busy={isDocumentLoading || isFolderChoosing}
        className={styles.documentArea}
        inert={isFolderChoosing ? true : undefined}
      >
        {savedMarkdown !== null ? (
          <header className={styles.documentBar}>
            <div className={styles.modeSwitch} aria-label="보기 방식">
              <button
                aria-pressed={mode === "read"}
                className={styles.modeButton}
                disabled={isFolderChoosing}
                onClick={() => setMode("read")}
                type="button"
              >
                읽기
              </button>
              <button
                aria-pressed={mode === "source"}
                className={styles.modeButton}
                disabled={isFolderChoosing || !canEdit}
                onClick={() => setMode("source")}
                title={
                  canEdit
                    ? undefined
                    : "줄바꿈 형식이 섞인 문서는 원본 보존을 위해 읽기만 지원합니다."
                }
                type="button"
              >
                소스
              </button>
            </div>
            <span className={styles.documentName} title={selectedFile ?? ""}>
              {selectedFile}
              {dirty ? <span aria-label="저장하지 않음"> •</span> : null}
            </span>
            <button
              className={styles.saveButton}
              disabled={!dirty || isSaving || isFolderChoosing}
              onClick={() => void saveDocument()}
              title="저장 (Ctrl+S)"
              type="button"
            >
              {isSaving ? "저장 중…" : "저장"}
            </button>
          </header>
        ) : null}

        {saveError ? (
          <div className={styles.saveError} role="alert">
            {saveError}
          </div>
        ) : null}

        {savedMarkdown !== null && canEdit ? (
          <div
            className={styles.sourcePane}
            hidden={mode !== "source"}
          >
            <SourceEditor
              initialValue={draft}
              isVisible={mode === "source"}
              key={selectedFile}
              onChange={(value) => {
                setDraft(value);
                setSaveError(null);
              }}
              readOnly={isFolderChoosing}
            />
          </div>
        ) : null}

        <div
          className={styles.readerPane}
          hidden={mode === "source" && savedMarkdown !== null}
        >
            {isDocumentLoading ? (
              <p className={styles.readerStatus}>문서를 읽는 중…</p>
            ) : null}
            {documentError ? (
              <p className={styles.readerError} role="alert">
                {documentError}
              </p>
            ) : null}
            {!isDocumentLoading &&
            documentError === null &&
            savedMarkdown === null ? (
              <div className={styles.emptyReader}>
                <h1>Markdown Reader</h1>
                <p>
                  왼쪽에서 Markdown 파일을 선택하면 이 영역에 읽기 화면이
                  표시됩니다.
                </p>
              </div>
            ) : null}
            {!isDocumentLoading &&
            documentError === null &&
            savedMarkdown !== null ? (
              <MarkdownReader markdown={draft} />
            ) : null}
        </div>
      </section>
    </main>
  );
}
