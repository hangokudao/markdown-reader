export type UiLanguage = "ko" | "en";

export const LANGUAGE_STORAGE_KEY = "markdown-reader.language";

export interface UiStrings {
  chooseFolder: string;
  chooseFolderErrorPrefix: string;
  chooseFolderInstruction: string;
  choosingFolder: string;
  closeGuardEditDisabledTitle: string;
  closeGuardErrorPrefix: string;
  directoryEmpty: string;
  directoryLoading: string;
  discardChangesConfirmation: string;
  documentLoading: string;
  documentReadErrorPrefix: string;
  documentRenderError: string;
  documentSaveErrorPrefix: string;
  editMode: string;
  emptyDocumentDescription: string;
  fileNavigationLabel: string;
  formatBold: string;
  formatBulletedList: string;
  formatHeading: string;
  formatItalic: string;
  formatNumberedList: string;
  formatQuote: string;
  formatToolbarLabel: string;
  folderEmpty: string;
  folderLoading: string;
  folderReadErrorPrefix: string;
  languageLabel: string;
  languageTitle: string;
  markdownFilesOnly: string;
  mixedLineEndingsTitle: string;
  modeGroupLabel: string;
  save: string;
  saveTitle: string;
  saving: string;
  selectFolderPrompt: string;
  sourceEditorError: string;
  sourceEditorLabel: string;
  sourceEditorRetry: string;
  unknownError: string;
  unsavedChangesLabel: string;
  viewMode: string;
}

export const uiStrings: Record<UiLanguage, UiStrings> = {
  ko: {
    chooseFolder: "폴더 선택",
    chooseFolderErrorPrefix: "폴더를 선택할 수 없습니다",
    chooseFolderInstruction: "위 버튼으로 읽을 폴더를 선택하세요.",
    choosingFolder: "선택 중…",
    closeGuardEditDisabledTitle:
      "편집을 시작하려면 창 닫기 보호가 필요합니다.",
    closeGuardErrorPrefix: "창 닫기 보호를 시작할 수 없습니다",
    directoryEmpty: "비어 있음",
    directoryLoading: "읽는 중…",
    discardChangesConfirmation:
      "저장하지 않은 변경 내용이 있습니다. 변경 내용을 버리고 계속할까요?",
    documentLoading: "문서를 읽는 중…",
    documentReadErrorPrefix: "문서를 열 수 없습니다",
    documentRenderError:
      "문서를 표시할 수 없습니다. 다른 파일을 선택해 계속하세요.",
    documentSaveErrorPrefix: "문서를 저장할 수 없습니다",
    editMode: "편집",
    emptyDocumentDescription:
      "왼쪽에서 Markdown 파일을 선택하면 이 영역에 보기 화면이 표시됩니다.",
    fileNavigationLabel: "Markdown 파일",
    formatBold: "굵게",
    formatBulletedList: "글머리 목록",
    formatHeading: "제목",
    formatItalic: "기울임",
    formatNumberedList: "번호 목록",
    formatQuote: "인용",
    formatToolbarLabel: "글 서식",
    folderEmpty: "이 폴더에 Markdown 파일이나 하위 폴더가 없습니다.",
    folderLoading: "폴더를 읽는 중…",
    folderReadErrorPrefix: "폴더를 읽을 수 없습니다",
    languageLabel: "인터페이스 언어",
    languageTitle: "인터페이스 언어 변경",
    markdownFilesOnly: ".md와 .markdown 파일만 표시합니다.",
    mixedLineEndingsTitle:
      "줄바꿈 형식이 섞인 문서는 원본 보존을 위해 보기만 지원합니다.",
    modeGroupLabel: "문서 모드",
    save: "저장",
    saveTitle: "저장 (Ctrl+S)",
    saving: "저장 중…",
    selectFolderPrompt: "폴더를 선택하세요",
    sourceEditorError:
      "소스 편집기를 표시할 수 없습니다. 다른 파일을 선택해 계속하세요.",
    sourceEditorLabel: "Markdown 소스 편집기",
    sourceEditorRetry: "편집기 다시 시도",
    unknownError: "알 수 없는 오류가 발생했습니다.",
    unsavedChangesLabel: "저장하지 않음",
    viewMode: "보기",
  },
  en: {
    chooseFolder: "Select folder",
    chooseFolderErrorPrefix: "Could not select a folder",
    chooseFolderInstruction: "Select a folder above to browse its files.",
    choosingFolder: "Selecting…",
    closeGuardEditDisabledTitle:
      "Close protection is required before editing can start.",
    closeGuardErrorPrefix: "Could not enable close protection",
    directoryEmpty: "Empty",
    directoryLoading: "Loading…",
    discardChangesConfirmation:
      "You have unsaved changes. Discard them and continue?",
    documentLoading: "Loading document…",
    documentReadErrorPrefix: "Could not open the document",
    documentRenderError:
      "Unable to display this document. Select another file to continue.",
    documentSaveErrorPrefix: "Could not save the document",
    editMode: "Edit",
    emptyDocumentDescription:
      "Select a Markdown file on the left to view it here.",
    fileNavigationLabel: "Markdown files",
    formatBold: "Bold",
    formatBulletedList: "Bulleted list",
    formatHeading: "Heading",
    formatItalic: "Italic",
    formatNumberedList: "Numbered list",
    formatQuote: "Quote",
    formatToolbarLabel: "Text formatting",
    folderEmpty: "This folder has no Markdown files or subfolders.",
    folderLoading: "Loading folder…",
    folderReadErrorPrefix: "Could not read the folder",
    languageLabel: "Interface language",
    languageTitle: "Change interface language",
    markdownFilesOnly: "Only .md and .markdown files are shown.",
    mixedLineEndingsTitle:
      "Documents with mixed line endings are view-only to preserve the original file.",
    modeGroupLabel: "Document mode",
    save: "Save",
    saveTitle: "Save (Ctrl+S)",
    saving: "Saving…",
    selectFolderPrompt: "Select a folder",
    sourceEditorError:
      "Unable to display the source editor. Select another file to continue.",
    sourceEditorLabel: "Markdown source editor",
    sourceEditorRetry: "Retry editor",
    unknownError: "An unknown error occurred.",
    unsavedChangesLabel: "Unsaved changes",
    viewMode: "View",
  },
};

export function isUiLanguage(value: string | null): value is UiLanguage {
  return value === "ko" || value === "en";
}

export function getInitialLanguage(): UiLanguage {
  if (typeof window !== "undefined") {
    try {
      const storedLanguage = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
      if (isUiLanguage(storedLanguage)) return storedLanguage;
    } catch {
      // Continue with the browser language when storage is unavailable.
    }
  }

  const browserLanguage =
    typeof navigator === "undefined" ? "" : navigator.language.toLowerCase();
  return browserLanguage.startsWith("ko") ? "ko" : "en";
}

export function storeLanguage(language: UiLanguage): void {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // The selector still works for this session when storage is unavailable.
  }
}
