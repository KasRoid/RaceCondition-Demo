export class Cache {
  private storage: Map<string, number> = new Map();

  async get(key: string): Promise<number | null> {
    const value = this.storage.get(key);
    return value !== undefined ? value : null;
  }

  async set(key: string, value: number): Promise<void> {
    this.storage.set(key, value);
  }

  clear(): void {
    this.storage.clear();
  }

  getAll(): Map<string, number> {
    return new Map(this.storage);
  }
}
