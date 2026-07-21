import { beforeEach, describe, expect, it, vi } from "vitest";

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));

vi.mock("@tauri-apps/api/core", () => ({ invoke }));

import {
  chooseRoot,
  listDirectory,
  readMarkdown,
  saveMarkdown,
} from "../src/backend";

describe("backend command boundary", () => {
  beforeEach(() => invoke.mockReset());

  it("lets Rust own folder selection without accepting a path", async () => {
    invoke.mockResolvedValue(null);

    await chooseRoot();

    expect(invoke).toHaveBeenCalledWith("choose_root");
  });

  it("includes the selected root epoch in every filesystem request", async () => {
    invoke.mockResolvedValue({});

    await listDirectory(17, "docs");
    await readMarkdown(17, "README.md");
    await saveMarkdown(17, "README.md", "draft", "revision");

    expect(invoke).toHaveBeenNthCalledWith(1, "list_directory", {
      request: { relativePath: "docs", rootId: 17 },
    });
    expect(invoke).toHaveBeenNthCalledWith(2, "read_markdown", {
      request: { relativePath: "README.md", rootId: 17 },
    });
    expect(invoke).toHaveBeenNthCalledWith(3, "save_markdown", {
      request: {
        expectedRevision: "revision",
        relativePath: "README.md",
        rootId: 17,
        text: "draft",
      },
    });
  });
});
