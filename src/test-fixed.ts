import { Cache } from './cache';
import { Database } from './database';
import { ViewServiceFixed } from './view-service-fixed';

async function runFixedTest() {
  console.log('='.repeat(80));
  console.log('FIXED VERSION TEST - With Lock-based Synchronization');
  console.log('='.repeat(80));
  console.log();

  const cache = new Cache();
  const db = new Database();
  const viewService = new ViewServiceFixed(cache, db);

  const articleId = 'article-1';
  const concurrentRequests = 100;
  const iterations = 5;

  console.log(`Test Configuration:`);
  console.log(`- Article ID: ${articleId}`);
  console.log(`- Concurrent Requests per iteration: ${concurrentRequests}`);
  console.log(`- Iterations: ${iterations}`);
  console.log(`- Expected Final View Count: ${concurrentRequests * iterations}`);
  console.log(`- Synchronization Strategy: Article ID-based Lock`);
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
      console.log(`  ✅ Values match perfectly`);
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
  } else {
    console.log(`✅ CACHE-DB CONSISTENCY: Cache and DB values are identical`);
  }

  const maxValue = Math.max(finalCacheValue || 0, finalDbValue || 0);
  const lostUpdates = expectedTotal - maxValue;

  if (lostUpdates > 0) {
    console.log(`❌ LOST UPDATES: ${lostUpdates} increments were lost (${((lostUpdates / expectedTotal) * 100).toFixed(2)}%)`);
  } else {
    console.log(`✅ NO LOST UPDATES: All ${expectedTotal} increments were successfully applied`);
  }

  if (finalCacheValue === expectedTotal && finalDbValue === expectedTotal) {
    console.log(`✅ SUCCESS: Race condition has been resolved!`);
  } else {
    console.log(`❌ FAILURE: Some inconsistency still exists`);
  }

  console.log();
  console.log(`Total execution time: ${endTime - startTime}ms`);
  console.log('='.repeat(80));
}

runFixedTest().catch(console.error);
