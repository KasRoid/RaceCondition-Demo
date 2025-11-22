import { Cache } from './cache';
import { Database } from './database';
import { LockManager } from './lock-manager';

export class ViewServiceFixed {
  private lockManager = new LockManager();

  constructor(
    private cache: Cache,
    private db: Database
  ) {}

  async incrementView(articleId: string): Promise<number> {
    return this.lockManager.acquireLock(articleId, async () => {
      let viewCount = await this.cache.get(articleId);

      if (viewCount === null) {
        viewCount = await this.db.get(articleId);

        if (viewCount === null) {
          viewCount = 0;
        }

        await this.cache.set(articleId, viewCount);
      }

      viewCount = viewCount + 1;

      await this.db.set(articleId, viewCount);

      await this.cache.set(articleId, viewCount);

      return viewCount;
    });
  }

  async getView(articleId: string): Promise<number> {
    const cacheValue = await this.cache.get(articleId);
    if (cacheValue !== null) {
      return cacheValue;
    }

    const dbValue = await this.db.get(articleId);
    return dbValue || 0;
  }
}
