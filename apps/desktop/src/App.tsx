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
  isDocumentDirty,
  lineSeparatorFor,
} from "./editSession";
import { DocumentErrorBoundary } from "./DocumentErrorBoundary";
import { runWithFolderSelectionLock } from "./folderSelectionLock";
import {
  getInitialLanguage,
  isUiLanguage,
  storeLanguage,
  uiStrings,
  type UiLanguage,
  type UiStrings,
} from "./i18n";
import { SourceEditor } from "./SourceEditor";
import styles from "./App.module.css";

type DirectoryStatus = "idle" | "loading" | "loaded" | "error";

interface DirectoryState {
  entries: FileSystemEntry[];
  error: ErrorDetail | null;
  status: DirectoryStatus;
}

type DirectoryMap = Map<string, DirectoryState>;

interface ErrorDetail {
  message: string | null;
}

const emptyDirectoryState: DirectoryState = {
  entries: [],
  error: null,
  status: "idle",
};

function errorDetail(error: unknown): ErrorDetail {
  if (typeof error === "string") return { message: error };
  if (error instanceof Error) return { message: error.message };
  return { message: null };
}

function localizedError(
  prefix: string,
  error: ErrorDetail,
  unknownError: string,
): string {
  return `${prefix}: ${error.message ?? unknownError}`;
}

interface TreeProps {
  directories: DirectoryMap;
  onFileOpen: (relativePath: string) => void;
  onToggleDirectory: (relativePath: string) => void;
  openDirectories: ReadonlySet<string>;
  selectedFile: string | null;
  strings: UiStrings;
}

function FileTree({
  directories,
  onFileOpen,
  onToggleDirectory,
  openDirectories,
  selectedFile,
  strings,
}: TreeProps): ReactNode {
  const rootState = directories.get("") ?? emptyDirectoryState;

  if (rootState.status === "loading") {
    return <p className={styles.treeStatus}>{strings.folderLoading}</p>;
  }

  if (rootState.status === "error") {
    return (
      <p className={styles.treeError} role="alert">
        {rootState.error
          ? localizedError(
              strings.folderReadErrorPrefix,
              rootState.error,
              strings.unknownError,
            )
          : strings.unknownError}
      </p>
    );
  }

  if (rootState.status === "loaded" && rootState.entries.length === 0) {
    return <p className={styles.treeStatus}>{strings.folderEmpty}</p>;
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
          strings={strings}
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
  strings,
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
  const directory =
    directories.get(entry.relativePath) ?? emptyDirectoryState;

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
            <li className={styles.nestedStatus}>
              {strings.directoryLoading}
            </li>
          ) : null}
          {directory.status === "error" ? (
            <li className={styles.nestedError} role="alert">
              {directory.error
                ? localizedError(
                    strings.folderReadErrorPrefix,
                    directory.error,
                    strings.unknownError,
                  )
                : strings.unknownError}
            </li>
          ) : null}
          {directory.status === "loaded" && directory.entries.length === 0 ? (
            <li className={styles.nestedStatus}>{strings.directoryEmpty}</li>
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
              strings={strings}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export function App(): ReactNode {
  const [language, setLanguage] = useState<UiLanguage>(getInitialLanguage);
  const [root, setRootInfo] = useState<RootInfo | null>(null);
  const [directories, setDirectories] = useState<DirectoryMap>(
    () => new Map(),
  );
  const [openDirectories, setOpenDirectories] = useState<Set<string>>(
    new Set(),
  );
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [savedMarkdown, setSavedMarkdown] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [revision, setRevision] = useState<string | null>(null);
  const [mode, setMode] = useState<"view" | "edit">("view");
  const [documentError, setDocumentError] = useState<ErrorDetail | null>(null);
  const [saveError, setSaveError] = useState<ErrorDetail | null>(null);
  const [isDocumentLoading, setIsDocumentLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isFolderChoosing, setIsFolderChoosing] = useState(false);
  const [folderError, setFolderError] = useState<ErrorDetail | null>(null);
  const [closeGuardError, setCloseGuardError] = useState<ErrorDetail | null>(
    null,
  );
  const [closeGuardReady, setCloseGuardReady] = useState(false);
  const [sourceEditorAttempt, setSourceEditorAttempt] = useState(0);
  const rootGeneration = useRef(0);
  const documentRequest = useRef(0);
  const folderSelectionLock = useRef({ current: false });
  const documentTransition = useRef(false);
  const saving = useRef(false);
  const strings = uiStrings[language];
  const discardMessage = useRef(strings.discardChangesConfirmation);
  discardMessage.current = strings.discardChangesConfirmation;
  const dirty = isDocumentDirty(savedMarkdown, draft);
  const canEdit =
    savedMarkdown !== null && lineSeparatorFor(savedMarkdown) !== null;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  useEffect(() => {
    document.documentElement.lang = language;
    storeLanguage(language);
  }, [language]);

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
          !window.confirm(discardMessage.current)
        ) {
          event.preventDefault();
        }
      })
      .then((stopListening) => {
        if (disposed) stopListening();
        else {
          unlisten = stopListening;
          setCloseGuardReady(true);
          setCloseGuardError(null);
        }
      })
      .catch((error: unknown) => {
        if (!disposed) {
          setCloseGuardReady(false);
          setCloseGuardError(errorDetail(error));
        }
      });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  function confirmLeavingDocument(): boolean {
    return canLeaveDocument(dirty, () =>
      window.confirm(strings.discardChangesConfirmation),
    );
  }

  async function loadDirectory(
    rootId: number,
    relativePath: string,
    generation: number,
  ): Promise<void> {
    setDirectories((current) => {
      const next = new Map(current);
      next.set(relativePath, {
        entries: current.get(relativePath)?.entries ?? [],
        error: null,
        status: "loading",
      });
      return next;
    });

    try {
      const entries = await listDirectory(rootId, relativePath);
      if (generation !== rootGeneration.current) return;

      setDirectories((current) => {
        const next = new Map(current);
        next.set(relativePath, { entries, error: null, status: "loaded" });
        return next;
      });
    } catch (error) {
      if (generation !== rootGeneration.current) return;

      setDirectories((current) => {
        const next = new Map(current);
        next.set(relativePath, {
          entries: [],
          error: errorDetail(error),
          status: "error",
        });
        return next;
      });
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
        setDirectories(new Map());
        setOpenDirectories(new Set());
        setSelectedFile(null);
        setSavedMarkdown(null);
        setDraft("");
        setRevision(null);
        setMode("view");
        setSourceEditorAttempt(0);
        setDocumentError(null);
        setSaveError(null);
        setIsDocumentLoading(false);
        documentTransition.current = false;
        setIsFolderChoosing(false);
        transitionReleased = true;
        void loadDirectory(nextRoot.rootId, "", generation);
      } catch (error) {
        setFolderError(errorDetail(error));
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

    const directory = directories.get(relativePath);
    if (
      !isOpen &&
      (directory === undefined ||
        directory.status === "idle" ||
        directory.status === "error")
    ) {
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
    setMode("view");
    setSourceEditorAttempt(0);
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
      setDocumentError(errorDetail(error));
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
      setSaveError(errorDetail(error));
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

  const folderErrorText = folderError
    ? localizedError(
        strings.chooseFolderErrorPrefix,
        folderError,
        strings.unknownError,
      )
    : null;
  const closeGuardErrorText = closeGuardError
    ? localizedError(
        strings.closeGuardErrorPrefix,
        closeGuardError,
        strings.unknownError,
      )
    : null;
  const editDisabledDescription = !closeGuardReady
    ? strings.closeGuardEditDisabledTitle
    : canEdit
      ? null
      : strings.mixedLineEndingsTitle;
  const editDescriptionId = !closeGuardReady
    ? "close-guard-description"
    : canEdit
      ? undefined
      : "mixed-line-endings-description";

  return (
    <main className={styles.appShell}>
      <aside className={styles.sidebar}>
        <header className={styles.sidebarHeader}>
          <div className={styles.rootSummary}>
            <strong className={styles.rootName}>
              {root?.name ?? strings.selectFolderPrompt}
            </strong>
            {root ? (
              <span className={styles.rootPath} title={root.displayPath}>
                {root.displayPath}
              </span>
            ) : (
              <span className={styles.rootPath}>{strings.markdownFilesOnly}</span>
            )}
          </div>
          <div className={styles.sidebarControls}>
            <button
              aria-busy={isFolderChoosing || undefined}
              className={styles.folderButton}
              disabled={isFolderChoosing || isSaving || isDocumentLoading}
              onClick={() => void chooseFolder()}
              type="button"
            >
              {isFolderChoosing ? strings.choosingFolder : strings.chooseFolder}
            </button>
            <label className={styles.languageControl}>
              <span className={styles.visuallyHidden}>
                {strings.languageLabel}
              </span>
              <select
                aria-label={strings.languageLabel}
                className={styles.languageSelect}
                onChange={(event) => {
                  const nextLanguage = event.currentTarget.value;
                  if (isUiLanguage(nextLanguage)) setLanguage(nextLanguage);
                }}
                title={strings.languageTitle}
                value={language}
              >
                <option lang="ko" value="ko">
                  한국어
                </option>
                <option lang="en" value="en">
                  English
                </option>
              </select>
            </label>
          </div>
          {folderErrorText ? (
            <p className={styles.folderError} role="alert">
              {folderErrorText}
            </p>
          ) : null}
          {closeGuardErrorText ? (
            <p className={styles.folderError} role="alert">
              {closeGuardErrorText}
            </p>
          ) : null}
        </header>

        <nav
          aria-label={strings.fileNavigationLabel}
          className={styles.fileNavigation}
          inert={isFolderChoosing ? true : undefined}
        >
          {root !== null || directories.get("")?.status === "error" ? (
            <FileTree
              directories={directories}
              onFileOpen={(relativePath) => void openFile(relativePath)}
              onToggleDirectory={toggleDirectory}
              openDirectories={openDirectories}
              selectedFile={selectedFile}
              strings={strings}
            />
          ) : (
            <p className={styles.treeStatus}>{strings.chooseFolderInstruction}</p>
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
            <div
              aria-label={strings.modeGroupLabel}
              className={styles.modeSwitch}
              role="group"
            >
              <button
                aria-pressed={mode === "view"}
                className={styles.modeButton}
                disabled={isFolderChoosing}
                onClick={() => setMode("view")}
                type="button"
              >
                {strings.viewMode}
              </button>
              <button
                aria-describedby={editDescriptionId}
                aria-pressed={mode === "edit"}
                className={styles.modeButton}
                disabled={isFolderChoosing || !canEdit || !closeGuardReady}
                onClick={() => setMode("edit")}
                title={editDisabledDescription ?? undefined}
                type="button"
              >
                {strings.editMode}
              </button>
              {editDisabledDescription ? (
                <span
                  className={styles.visuallyHidden}
                  id={editDescriptionId}
                >
                  {editDisabledDescription}
                </span>
              ) : null}
            </div>
            <span className={styles.documentName} title={selectedFile ?? ""}>
              {selectedFile}
              {dirty ? (
                <span aria-label={strings.unsavedChangesLabel}> •</span>
              ) : null}
            </span>
            <button
              className={styles.saveButton}
              disabled={!dirty || isSaving || isFolderChoosing}
              onClick={() => void saveDocument()}
              title={strings.saveTitle}
              type="button"
            >
              {isSaving ? strings.saving : strings.save}
            </button>
          </header>
        ) : null}

        {saveError ? (
          <div className={styles.saveError} role="alert">
            {localizedError(
              strings.documentSaveErrorPrefix,
              saveError,
              strings.unknownError,
            )}
          </div>
        ) : null}

        {savedMarkdown !== null && canEdit && closeGuardReady ? (
          <div className={styles.sourcePane} hidden={mode !== "edit"}>
            <DocumentErrorBoundary
              fallback={
                <div className={styles.readerPane}>
                  <p className={styles.readerError} role="alert">
                    {strings.sourceEditorError}
                  </p>
                  <button
                    className={styles.modeButton}
                    onClick={() =>
                      setSourceEditorAttempt((current) => current + 1)
                    }
                    type="button"
                  >
                    {strings.sourceEditorRetry}
                  </button>
                </div>
              }
              key={`${selectedFile}:${sourceEditorAttempt}`}
            >
              <SourceEditor
                ariaLabel={strings.sourceEditorLabel}
                formattingLabels={{
                  bold: strings.formatBold,
                  bulletedList: strings.formatBulletedList,
                  heading: strings.formatHeading,
                  italic: strings.formatItalic,
                  numberedList: strings.formatNumberedList,
                  quote: strings.formatQuote,
                  toolbar: strings.formatToolbarLabel,
                }}
                initialValue={draft}
                isVisible={mode === "edit"}
                onChange={(value) => {
                  setDraft(value);
                  setSaveError(null);
                }}
                readOnly={isFolderChoosing}
              />
            </DocumentErrorBoundary>
          </div>
        ) : null}

        <div
          className={styles.readerPane}
          hidden={mode === "edit" && savedMarkdown !== null}
        >
          {isDocumentLoading ? (
            <p className={styles.readerStatus}>{strings.documentLoading}</p>
          ) : null}
          {documentError ? (
            <p className={styles.readerError} role="alert">
              {localizedError(
                strings.documentReadErrorPrefix,
                documentError,
                strings.unknownError,
              )}
            </p>
          ) : null}
          {!isDocumentLoading &&
          documentError === null &&
          savedMarkdown === null ? (
            <div className={styles.emptyReader}>
              <h1>Markdown Reader</h1>
              <p>{strings.emptyDocumentDescription}</p>
            </div>
          ) : null}
          {!isDocumentLoading &&
          documentError === null &&
          savedMarkdown !== null &&
          mode === "view" ? (
            <DocumentErrorBoundary
              fallback={
                <p className={styles.readerError} role="alert">
                  {strings.documentRenderError}
                </p>
              }
              key={selectedFile}
            >
              <MarkdownReader locale={language} markdown={draft} />
            </DocumentErrorBoundary>
          ) : null}
        </div>
      </section>
    </main>
  );
}
