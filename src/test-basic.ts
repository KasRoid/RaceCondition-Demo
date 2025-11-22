import { Cache } from './cache';
import { Database } from './database';
import { ViewServiceBasic } from './view-service-basic';

async function runBasicTest() {
  console.log('='.repeat(80));
  console.log('BASIC VERSION TEST - Race Condition Demonstration');
  console.log('='.repeat(80));
  console.log();

  const cache = new Cache();
  const db = new Database();
  const viewService = new ViewServiceBasic(cache, db);

  const articleId = 'article-1';
  const concurrentRequests = 100;
  const iterations = 5;

  console.log(`Test Configuration:`);
  console.log(`- Article ID: ${articleId}`);
  console.log(`- Concurrent Requests per iteration: ${concurrentRequests}`);
  console.log(`- Iterations: ${iterations}`);
  console.log(`- Expected Final View Count: ${concurrentRequests * iterations}`);
  console.log();

  const startTime = Date.now();

  for (let iter = 1; iter <= iterations; iter++) {
    console.log(`\nIteration ${iter}/${iterations} - Sending ${concurrentRequests} concurrent requests...`);

    const promises = Array.from({ length: concurrentRequests }, () =>
      viewService.incrementView(articleId)
    );

    await Promise.all(promises);

    const cacheValue = await cache.get(articleId);
    const dbValue = await db.get(articleId);
    const expectedValue = concurrentRequests * iter;

    console.log(`  Cache Value: ${cacheValue}`);
    console.log(`  DB Value: ${dbValue}`);
    console.log(`  Expected: ${expectedValue}`);

    if (cacheValue !== expectedValue || dbValue !== expectedValue) {
      console.log(`  ❌ INCONSISTENCY DETECTED!`);
      console.log(`     Lost updates: ${expectedValue - Math.max(cacheValue || 0, dbValue || 0)}`);
    } else {
      console.log(`  ✅ Values match`);
    }
  }

  const endTime = Date.now();

  console.log();
  console.log('='.repeat(80));
  console.log('FINAL RESULTS');
  console.log('='.repeat(80));

  const finalCacheValue = await cache.get(articleId);
  const finalDbValue = await db.get(articleId);
  const expectedTotal = concurrentRequests * iterations;

  console.log(`Cache Final Value: ${finalCacheValue}`);
  console.log(`DB Final Value: ${finalDbValue}`);
  console.log(`Expected Value: ${expectedTotal}`);
  console.log();

  if (finalCacheValue !== finalDbValue) {
    console.log(`❌ CACHE-DB INCONSISTENCY: Cache and DB have different values!`);
    console.log(`   Difference: ${Math.abs((finalCacheValue || 0) - (finalDbValue || 0))}`);
  }

  const maxValue = Math.max(finalCacheValue || 0, finalDbValue || 0);
  const lostUpdates = expectedTotal - maxValue;

  if (lostUpdates > 0) {
    console.log(`❌ LOST UPDATES: ${lostUpdates} increments were lost (${((lostUpdates / expectedTotal) * 100).toFixed(2)}%)`);
  }

  if (finalCacheValue === expectedTotal && finalDbValue === expectedTotal) {
    console.log(`✅ SUCCESS: All updates were correctly applied!`);
  } else {
    console.log(`❌ FAILURE: Race condition caused data inconsistency`);
  }

  console.log();
  console.log(`Total execution time: ${endTime - startTime}ms`);
  console.log('='.repeat(80));
}

runBasicTest().catch(console.error);
