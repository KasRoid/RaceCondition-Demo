import { Cache } from './cache';
import { Database } from './database';
import { ViewServiceBasic } from './view-service-basic';
import { ViewServiceFixed } from './view-service-fixed';

interface TestResult {
  version: string;
  expectedTotal: number;
  finalCacheValue: number | null;
  finalDbValue: number | null;
  lostUpdates: number;
  cacheDbConsistent: boolean;
  executionTime: number;
  success: boolean;
}

async function runTest(
  version: string,
  viewService: ViewServiceBasic | ViewServiceFixed,
  cache: Cache,
  db: Database,
  concurrentRequests: number,
  iterations: number
): Promise<TestResult> {
  console.log(`\nRunning ${version}...`);
  const startTime = Date.now();

  for (let iter = 1; iter <= iterations; iter++) {
    const promises = Array.from({ length: concurrentRequests }, () =>
      viewService.incrementView('article-1')
    );
    await Promise.all(promises);
  }

  const endTime = Date.now();

  const finalCacheValue = await cache.get('article-1');
  const finalDbValue = await db.get('article-1');
  const expectedTotal = concurrentRequests * iterations;
  const maxValue = Math.max(finalCacheValue || 0, finalDbValue || 0);
  const lostUpdates = expectedTotal - maxValue;
  const cacheDbConsistent = finalCacheValue === finalDbValue;
  const success = finalCacheValue === expectedTotal && finalDbValue === expectedTotal;

  return {
    version,
    expectedTotal,
    finalCacheValue,
    finalDbValue,
    lostUpdates,
    cacheDbConsistent,
    executionTime: endTime - startTime,
    success
  };
}

function printResult(result: TestResult) {
  console.log(`\n${'='.repeat(80)}`);
  console.log(`${result.version} RESULTS`);
  console.log('='.repeat(80));
  console.log(`Expected Total:        ${result.expectedTotal}`);
  console.log(`Cache Final Value:     ${result.finalCacheValue}`);
  console.log(`DB Final Value:        ${result.finalDbValue}`);
  console.log(`Lost Updates:          ${result.lostUpdates} (${((result.lostUpdates / result.expectedTotal) * 100).toFixed(2)}%)`);
  console.log(`Cache-DB Consistent:   ${result.cacheDbConsistent ? '✅ Yes' : '❌ No'}`);
  console.log(`All Updates Applied:   ${result.success ? '✅ Yes' : '❌ No'}`);
  console.log(`Execution Time:        ${result.executionTime}ms`);
  console.log('='.repeat(80));
}

async function runComparisonTest() {
  console.log('='.repeat(80));
  console.log('COMPREHENSIVE COMPARISON TEST');
  console.log('='.repeat(80));

  const concurrentRequests = 100;
  const iterations = 5;

  console.log(`\nTest Configuration:`);
  console.log(`- Concurrent Requests per iteration: ${concurrentRequests}`);
  console.log(`- Iterations: ${iterations}`);
  console.log(`- Total Expected Increments: ${concurrentRequests * iterations}`);

  const cache1 = new Cache();
  const db1 = new Database();
  const basicService = new ViewServiceBasic(cache1, db1);

  const basicResult = await runTest(
    'BASIC VERSION (No Synchronization)',
    basicService,
    cache1,
    db1,
    concurrentRequests,
    iterations
  );

  const cache2 = new Cache();
  const db2 = new Database();
  const fixedService = new ViewServiceFixed(cache2, db2);

  const fixedResult = await runTest(
    'FIXED VERSION (Lock-based Synchronization)',
    fixedService,
    cache2,
    db2,
    concurrentRequests,
    iterations
  );

  printResult(basicResult);
  printResult(fixedResult);

  console.log(`\n${'='.repeat(80)}`);
  console.log('COMPARISON SUMMARY');
  console.log('='.repeat(80));
  console.log(`\nData Integrity:`);
  console.log(`  Basic Version Lost Updates:  ${basicResult.lostUpdates} (${((basicResult.lostUpdates / basicResult.expectedTotal) * 100).toFixed(2)}%)`);
  console.log(`  Fixed Version Lost Updates:  ${fixedResult.lostUpdates} (${((fixedResult.lostUpdates / fixedResult.expectedTotal) * 100).toFixed(2)}%)`);
  console.log(`  Improvement:                 ${basicResult.lostUpdates - fixedResult.lostUpdates} updates recovered`);

  console.log(`\nCache-DB Consistency:`);
  console.log(`  Basic Version:               ${basicResult.cacheDbConsistent ? '✅ Consistent' : '❌ Inconsistent'}`);
  console.log(`  Fixed Version:               ${fixedResult.cacheDbConsistent ? '✅ Consistent' : '❌ Inconsistent'}`);

  console.log(`\nPerformance:`);
  console.log(`  Basic Version Time:          ${basicResult.executionTime}ms`);
  console.log(`  Fixed Version Time:          ${fixedResult.executionTime}ms`);
  console.log(`  Overhead:                    ${fixedResult.executionTime - basicResult.executionTime}ms (${((fixedResult.executionTime / basicResult.executionTime - 1) * 100).toFixed(2)}% slower)`);

  console.log(`\nConclusion:`);
  if (fixedResult.success && !basicResult.success) {
    console.log(`  ✅ Lock-based synchronization successfully resolved the race condition!`);
    console.log(`  ✅ All ${fixedResult.expectedTotal} increments were correctly applied.`);
    console.log(`  ⚠️  Trade-off: ${((fixedResult.executionTime / basicResult.executionTime - 1) * 100).toFixed(2)}% performance overhead due to serialization.`);
  } else if (!fixedResult.success) {
    console.log(`  ❌ Lock-based synchronization did not fully resolve the issue.`);
  } else {
    console.log(`  ⚠️  Unexpected result: Both versions succeeded.`);
  }

  console.log('='.repeat(80));
}

runComparisonTest().catch(console.error);
