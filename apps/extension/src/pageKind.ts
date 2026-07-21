export type SupportedPageKind = "repository-readme" | "markdown-blob";

export function classifySupportedGitHubUrl(
  rawUrl: string | URL,
): SupportedPageKind | null {
  let url: URL;
  try {
    url = rawUrl instanceof URL ? rawUrl : new URL(rawUrl);
  } catch {
    return null;
  }

  if (url.protocol !== "https:" || url.hostname !== "github.com") {
    return null;
  }

  const segments = url.pathname.split("/").filter(Boolean);
  if (segments.length === 2) return "repository-readme";

  const filename = segments.at(-1);
  if (
    segments.length >= 5 &&
    segments[2] === "blob" &&
    filename !== undefined &&
    /\.(?:md|markdown)$/i.test(filename)
  ) {
    return "markdown-blob";
  }

  return null;
}
