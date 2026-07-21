export interface FolderSelectionLock {
  current: boolean;
}

export async function runWithFolderSelectionLock<T>(
  lock: FolderSelectionLock,
  task: () => Promise<T>,
): Promise<T | undefined> {
  if (lock.current) return undefined;

  lock.current = true;
  try {
    return await task();
  } finally {
    lock.current = false;
  }
}
