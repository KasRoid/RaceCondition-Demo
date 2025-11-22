export class LockManager {
  private locks: Map<string, Promise<void>> = new Map();

  async acquireLock<T>(key: string, callback: () => Promise<T>): Promise<T> {
    while (this.locks.has(key)) {
      await this.locks.get(key);
    }

    let releaseLock: () => void;
    const lockPromise = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });

    this.locks.set(key, lockPromise);

    try {
      const result = await callback();
      return result;
    } finally {
      this.locks.delete(key);
      releaseLock!();
    }
  }
}
