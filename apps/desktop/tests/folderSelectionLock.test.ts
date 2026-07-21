import { describe, expect, it } from "vitest";
import { runWithFolderSelectionLock } from "../src/folderSelectionLock";

describe("runWithFolderSelectionLock", () => {
  it("blocks a second task while the first task is running", async () => {
    const lock = { current: false };
    let release: (() => void) | undefined;
    const first = runWithFolderSelectionLock(lock, () =>
      new Promise<number>((resolve) => {
        release = () => resolve(1);
      }),
    );

    await expect(
      runWithFolderSelectionLock(lock, async () => 2),
    ).resolves.toBeUndefined();
    expect(lock.current).toBe(true);

    release?.();
    await expect(first).resolves.toBe(1);
    expect(lock.current).toBe(false);
  });

  it("releases the lock when the task fails", async () => {
    const lock = { current: false };

    await expect(
      runWithFolderSelectionLock(lock, async () => {
        throw new Error("dialog failed");
      }),
    ).rejects.toThrow("dialog failed");
    expect(lock.current).toBe(false);
  });
});
