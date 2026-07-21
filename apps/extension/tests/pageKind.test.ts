import { describe, expect, it } from "vitest";
import { classifySupportedGitHubUrl } from "../src/pageKind";

describe("classifySupportedGitHubUrl", () => {
  it.each([
    ["https://github.com/openai/openai-node", "repository-readme"],
    ["https://github.com/openai/openai-node?tab=readme-ov-file", "repository-readme"],
    ["https://github.com/openai/openai-node/blob/main/README.md", "markdown-blob"],
    ["https://github.com/openai/openai-node/blob/release/docs/GUIDE.MARKDOWN", "markdown-blob"],
  ] as const)("accepts %s", (url, expected) => {
    expect(classifySupportedGitHubUrl(url)).toBe(expected);
  });

  it.each([
    "http://github.com/openai/openai-node",
    "https://gist.github.com/openai/example",
    "https://github.com/openai/openai-node/issues/1",
    "https://github.com/openai/openai-node/pull/1",
    "https://github.com/openai/openai-node/tree/main/docs",
    "https://github.com/openai/openai-node/blob/main/README.txt",
    "not a url",
  ])("rejects %s", (url) => {
    expect(classifySupportedGitHubUrl(url)).toBeNull();
  });
});
