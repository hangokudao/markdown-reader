import { invoke } from "@tauri-apps/api/core";

export type EntryKind = "directory" | "file";

export interface FileSystemEntry {
  kind: EntryKind;
  name: string;
  relativePath: string;
}

export interface RootInfo {
  displayPath: string;
  name: string;
  rootId: number;
}

interface PathRequest {
  relativePath: string;
  rootId: number;
}

export interface MarkdownDocument {
  text: string;
  revision: string;
}

export interface SaveMarkdownResult {
  revision: string;
}

export function chooseRoot(): Promise<RootInfo | null> {
  return invoke<RootInfo | null>("choose_root");
}

export function listDirectory(
  rootId: number,
  relativePath: string,
): Promise<FileSystemEntry[]> {
  const request: PathRequest = { relativePath, rootId };
  return invoke<FileSystemEntry[]>("list_directory", { request });
}

export function readMarkdown(
  rootId: number,
  relativePath: string,
): Promise<MarkdownDocument> {
  const request: PathRequest = { relativePath, rootId };
  return invoke<MarkdownDocument>("read_markdown", { request });
}

export function saveMarkdown(
  rootId: number,
  relativePath: string,
  text: string,
  expectedRevision: string,
): Promise<SaveMarkdownResult> {
  return invoke<SaveMarkdownResult>("save_markdown", {
    request: { rootId, relativePath, text, expectedRevision },
  });
}
