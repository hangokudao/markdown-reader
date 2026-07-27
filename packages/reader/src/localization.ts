export type ReaderLocale = "ko" | "en";

interface ReaderStrings {
  documentLabel: string;
  footnoteBackLabel: string;
  footnoteLabel: string;
  imageLabel: string;
  imageWithAltPrefix: string;
  linkDisabledTitle: string;
}

export const readerStrings: Record<ReaderLocale, ReaderStrings> = {
  ko: {
    documentLabel: "Markdown 문서",
    footnoteBackLabel: "본문으로 돌아가기",
    footnoteLabel: "각주",
    imageLabel: "이미지",
    imageWithAltPrefix: "이미지",
    linkDisabledTitle: "링크 이동은 이번 버전에서 지원하지 않습니다.",
  },
  en: {
    documentLabel: "Markdown document",
    footnoteBackLabel: "Back to content",
    footnoteLabel: "Footnotes",
    imageLabel: "Image",
    imageWithAltPrefix: "Image",
    linkDisabledTitle: "Opening links is not supported in this version.",
  },
};
