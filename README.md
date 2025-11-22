# 멀티스레드 환경에서의 캐시-DB 조회수 불일치 실험

## 1. 프로젝트 개요

이 프로젝트는 멀티스레드 환경에서 캐시와 DB 간에 발생하는 race condition과 타이밍 이슈를 직접 재현하고, 이를 해결하는 방법을 구현한 실험입니다.

### 기술 스택
- **언어**: TypeScript
- **런타임**: Node.js
- **캐시/DB**: In-memory Map 구조
- **동시성 처리**: Promise-based 비동기 처리

---

## 2. 프로젝트 구조

```
src/
├── cache.ts                  # 캐시 구현 (In-memory)
├── database.ts               # DB 구현 (In-memory, 지연 시뮬레이션)
├── lock-manager.ts           # 락 매니저 (동시성 제어)
├── view-service-basic.ts     # 기본 버전 (Race Condition 발생)
├── view-service-fixed.ts     # 개선 버전 (Lock 적용)
├── test-basic.ts             # 기본 버전 테스트
├── test-fixed.ts             # 개선 버전 테스트
└── test-comparison.ts        # 비교 테스트
```

---

## 3. 설치 및 실행

### 설치
```bash
npm install
```

### 테스트 실행

```bash
# 기본 버전 테스트 (Race Condition 재현)
npm run test:basic

# 개선 버전 테스트 (Lock 적용)
npm run test:fixed

# 비교 테스트 (두 버전 비교)
npm run test:comparison
```

---

## 4. 기본 구조 테스트 결과 (불일치 사례)

### 테스트 설정
- 동시 요청 수: 100개
- 반복 횟수: 5회
- 총 예상 조회수: 500

### 실행 결과

```
================================================================================
BASIC VERSION TEST - Race Condition Demonstration
================================================================================

Test Configuration:
- Article ID: article-1
- Concurrent Requests per iteration: 100
- Iterations: 5
- Expected Final View Count: 500


Iteration 1/5 - Sending 100 concurrent requests...
  Cache Value: 1
  DB Value: 1
  Expected: 100
  ❌ INCONSISTENCY DETECTED!
     Lost updates: 99

Iteration 2/5 - Sending 100 concurrent requests...
  Cache Value: 2
  DB Value: 2
  Expected: 200
  ❌ INCONSISTENCY DETECTED!
     Lost updates: 198

[... 중략 ...]

================================================================================
FINAL RESULTS
================================================================================
Cache Final Value: 5
DB Final Value: 5
Expected Value: 500

❌ LOST UPDATES: 495 increments were lost (99.00%)
❌ FAILURE: Race condition caused data inconsistency

Total execution time: 157ms
================================================================================
```

### 주요 관찰 사항
- **99%의 업데이트 손실**: 500번의 증가 중 495번이 손실되어 최종값이 5만 남음
- **캐시-DB 일치**: 흥미롭게도 캐시와 DB는 서로 일치하지만, 모두 잘못된 값
- **실행 시간**: 157ms (매우 빠르지만 데이터 무결성 파괴)

---

## 5. 발생한 Race Condition 및 타이밍 이슈 분석

### 5.1 Lost Update (업데이트 손실)

**발생 시나리오:**

```
시간축: ─────────────────────────────────────>

Thread 1:  읽기(0) ──────> +1 ─────────> 쓰기(1)
Thread 2:        읽기(0) ──────> +1 ─────────> 쓰기(1)
Thread 3:              읽기(0) ──────> +1 ─────────> 쓰기(1)
```

여러 스레드가 거의 동시에 같은 값(0)을 읽고, 각각 +1을 한 후 쓰기를 수행합니다. 결과적으로 3번의 증가가 발생했지만 최종값은 1이 됩니다.

**코드상의 문제:**
```typescript
// src/view-service-basic.ts:13-28
async incrementView(articleId: string): Promise<number> {
  let viewCount = await this.cache.get(articleId);  // ← 여러 스레드가 동시에 읽기

  if (viewCount === null) {
    viewCount = await this.db.get(articleId);
    if (viewCount === null) {
      viewCount = 0;
    }
    await this.cache.set(articleId, viewCount);
  }

  viewCount = viewCount + 1;  // ← 로컬 변수에서 증가 (원자적이지 않음)

  await this.db.set(articleId, viewCount);    // ← 여러 스레드가 같은 값을 쓰기
  await this.cache.set(articleId, viewCount);  // ← 마지막 쓰기가 이전 쓰기를 덮어씀

  return viewCount;
}
```

### 5.2 Cache Miss Thundering Herd

초기 상태에서 여러 스레드가 동시에 캐시 미스를 경험하면, 모두 DB에서 0을 읽어온 후 캐시에 쓰기를 시도합니다. 이로 인해:

1. 모든 스레드가 초기값 0을 읽음
2. 각각 1로 증가
3. DB와 캐시에 1을 씀
4. 100번의 요청이 있었지만 최종값은 1

### 5.3 Read-Modify-Write Race Condition

가장 근본적인 문제는 "읽기-수정-쓰기" 작업이 **원자적(atomic)이지 않다**는 것입니다.

```
읽기 → 수정 → 쓰기
```

이 세 단계 사이에 다른 스레드가 끼어들 수 있어, 서로의 변경 사항을 덮어씁니다.

---

## 6. 선택한 해결 전략 및 설계 이유

### 6.1 선택한 전략: **게시글 ID 단위 Lock (Article-level Locking)**

### 6.2 설계 이유

#### (1) 전체 락 vs ID 단위 락

| 전략 | 장점 | 단점 |
|------|------|------|
| **전체 락** | 구현 단순 | 모든 게시글이 하나의 락을 공유 → 병목 심각 |
| **ID 단위 락** ✅ | 다른 게시글은 동시 처리 가능 | 약간 복잡 |

**선택 근거**: 실제 서비스에서는 여러 게시글이 동시에 조회되므로, ID 단위 락이 더 합리적입니다.

#### (2) Lock vs Atomic Operations

| 전략 | 적용 가능성 |
|------|------------|
| **AtomicInteger** | JavaScript에 없음 (Java/C++ 전용) |
| **Redis INCR** | Redis를 사용하지 않는 구조 |
| **Mutex Lock** ✅ | Promise 기반으로 구현 가능 |

**선택 근거**: TypeScript 환경에서 Promise 기반 락 구현이 가장 적합합니다.

### 6.3 구현 방법

**Lock Manager 구현** (src/lock-manager.ts)
```typescript
export class LockManager {
  private locks: Map<string, Promise<void>> = new Map();

  async acquireLock<T>(key: string, callback: () => Promise<T>): Promise<T> {
    // 현재 락이 있으면 대기
    while (this.locks.has(key)) {
      await this.locks.get(key);
    }

    // 새 락 생성
    let releaseLock: () => void;
    const lockPromise = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });

    this.locks.set(key, lockPromise);

    try {
      // 임계 영역 실행
      const result = await callback();
      return result;
    } finally {
      // 락 해제
      this.locks.delete(key);
      releaseLock!();
    }
  }
}
```

**개선된 서비스** (src/view-service-fixed.ts)
```typescript
async incrementView(articleId: string): Promise<number> {
  return this.lockManager.acquireLock(articleId, async () => {
    // 이 블록 전체가 원자적으로 실행됨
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
```

### 6.4 작동 원리

```
Thread 1: [락 획득] ──> [읽기-수정-쓰기] ──> [락 해제]
Thread 2:              [대기...]              ──> [락 획득] ──> [읽기-수정-쓰기] ──> [락 해제]
Thread 3:              [대기.....................]              ──> [락 획득] ──> ...
```

- 같은 게시글 ID에 대해서는 한 번에 하나의 스레드만 작업
- 다른 게시글 ID는 동시에 처리 가능

---

## 7. 개선 후 테스트 결과 비교

### 7.1 개선 버전 단독 테스트

```
================================================================================
FIXED VERSION TEST - With Lock-based Synchronization
================================================================================

Iteration 1/5 - Sending 100 concurrent requests...
  Cache Value: 100
  DB Value: 100
  Expected: 100
  ✅ Values match perfectly

[... 모든 iteration에서 일치 ...]

================================================================================
FINAL RESULTS
================================================================================
Cache Final Value: 500
DB Final Value: 500
Expected Value: 500

✅ CACHE-DB CONSISTENCY: Cache and DB values are identical
✅ NO LOST UPDATES: All 500 increments were successfully applied
✅ SUCCESS: Race condition has been resolved!

Total execution time: 10291ms
================================================================================
```

### 7.2 종합 비교

```
================================================================================
COMPARISON SUMMARY
================================================================================

Data Integrity:
  Basic Version Lost Updates:  495 (99.00%)
  Fixed Version Lost Updates:  0 (0.00%)
  Improvement:                 495 updates recovered

Cache-DB Consistency:
  Basic Version:               ❌ Inconsistent (값은 같지만 틀림)
  Fixed Version:               ✅ Consistent (값이 같고 정확함)

Performance:
  Basic Version Time:          157ms
  Fixed Version Time:          10350ms
  Overhead:                    10193ms (6492.36% slower)

Conclusion:
  ✅ Lock-based synchronization successfully resolved the race condition!
  ✅ All 500 increments were correctly applied.
  ⚠️  Trade-off: 6492.36% performance overhead due to serialization.
================================================================================
```

### 7.3 결과 분석

| 항목 | 기본 버전 | 개선 버전 | 차이 |
|------|-----------|-----------|------|
| **데이터 정확성** | ❌ 99% 손실 | ✅ 100% 정확 | +495 업데이트 |
| **캐시-DB 일치** | ❌ 틀린 값으로 일치 | ✅ 정확한 값으로 일치 | 완전 해결 |
| **실행 시간** | 157ms | 10350ms | 약 65배 느림 |
| **처리량** | 높음 (부정확) | 낮음 (정확) | Trade-off |

---

## 8. 성능 vs 정확성 트레이드오프

### 8.1 왜 65배나 느려졌는가?

1. **직렬화(Serialization)**: 100개의 동시 요청이 순차적으로 처리됨
2. **DB 지연 시뮬레이션**: 각 요청마다 10-30ms의 DB 쓰기 지연
3. **누적 효과**: 100개 × 평균 20ms = 약 2000ms per iteration

### 8.2 실제 서비스에서의 최적화 방안

만약 실제 프로덕션 환경이라면:

#### (1) Redis Atomic Operations 사용
```typescript
// Redis INCR 명령은 원자적이므로 락 불필요
await redis.incr(`article:${articleId}:views`);
```

#### (2) Write-behind Cache 패턴
```typescript
// 캐시만 즉시 업데이트, DB는 배치로 처리
await cache.incr(articleId);
queue.push({ articleId, timestamp: Date.now() });
```

#### (3) Eventual Consistency 허용
- 조회수는 실시간 정확도가 중요하지 않을 수 있음
- 일정 간격으로 동기화하는 방식도 고려 가능

---

## 9. 학습 내용 및 결론

### 9.1 발견한 Race Condition 유형

1. **Lost Update**: 동시 읽기-수정-쓰기로 인한 업데이트 손실
2. **Cache Thundering Herd**: 동시 캐시 미스로 인한 초기값 덮어쓰기
3. **Non-atomic RMW**: 읽기-수정-쓰기가 원자적이지 않음

### 9.2 해결 방법의 효과

- ✅ **데이터 무결성**: 100% 달성
- ✅ **캐시-DB 일치**: 완벽하게 보장
- ⚠️ **성능**: 약 65배 저하 (직렬화로 인한 Trade-off)

### 9.3 실무 적용 시 고려사항

1. **락의 범위**: 전체 락 vs ID 단위 락 vs 필드 단위 락
2. **락의 타입**: 비관적 락 vs 낙관적 락
3. **성능 요구사항**: 정확성 vs 처리량 vs 지연시간
4. **인프라**: Redis, DB의 원자적 연산 활용 여부

### 9.4 최종 결론

멀티스레드 환경에서는 **공유 자원에 대한 동시 접근을 반드시 제어**해야 합니다.
본 실험을 통해 race condition이 얼마나 쉽게 발생하고, 데이터 무결성을 얼마나 심각하게 파괴하는지 확인했습니다.

락 기반 동기화는 문제를 완벽히 해결하지만 성능 비용이 큽니다.
실제 서비스에서는 비즈니스 요구사항에 따라 **정확성과 성능 사이의 균형**을 찾아야 합니다.

---

## 10. 참고 자료

- [Node.js Worker Threads](https://nodejs.org/api/worker_threads.html)
- [Redis Atomic Operations](https://redis.io/commands/incr)
- [Database Concurrency Control](https://en.wikipedia.org/wiki/Concurrency_control)
- [Promise-based Mutex in JavaScript](https://spin.atomicobject.com/2018/09/10/javascript-concurrency/)
