export class Database {
  private storage: Map<string, number> = new Map();

  async get(key: string): Promise<number | null> {
    await this.simulateDelay(5, 15);
    const value = this.storage.get(key);
    return value !== undefined ? value : null;
  }

  async set(key: string, value: number): Promise<void> {
    await this.simulateDelay(10, 30);
    this.storage.set(key, value);
  }

  clear(): void {
    this.storage.clear();
  }

  getAll(): Map<string, number> {
    return new Map(this.storage);
  }

  private async simulateDelay(minMs: number, maxMs: number): Promise<void> {
    const delay = Math.random() * (maxMs - minMs) + minMs;
    await new Promise(resolve => setTimeout(resolve, delay));
  }
}
