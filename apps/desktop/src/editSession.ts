export const DISCARD_CHANGES_MESSAGE =
  "저장하지 않은 변경 내용이 있습니다. 변경 내용을 버리고 계속할까요?";

export function isDocumentDirty(saved: string | null, draft: string): boolean {
  return saved !== null && saved !== draft;
}

export function canLeaveDocument(
  dirty: boolean,
  confirmDiscard: () => boolean,
): boolean {
  return !dirty || confirmDiscard();
}

export function lineSeparatorFor(
  text: string,
): "\r\n" | "\r" | "\n" | null {
  const separators = text.match(/\r\n|\r|\n/g) ?? [];
  const firstSeparator = separators[0];
  if (separators.some((separator) => separator !== firstSeparator)) {
    return null;
  }
  if (firstSeparator === "\r\n" || firstSeparator === "\r") {
    return firstSeparator;
  }
  return "\n";
}
