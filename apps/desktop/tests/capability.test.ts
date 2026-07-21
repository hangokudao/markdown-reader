import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("Tauri main window capability", () => {
  it("allows only the event permissions required by the close guard", () => {
    const capability = JSON.parse(
      readFileSync(
        new URL("../src-tauri/capabilities/main.json", import.meta.url),
        "utf8",
      ),
    ) as { permissions: string[] };

    expect(capability.permissions).toEqual([
      "core:event:allow-listen",
      "core:event:allow-unlisten",
      "core:window:allow-destroy",
    ]);
  });
});
