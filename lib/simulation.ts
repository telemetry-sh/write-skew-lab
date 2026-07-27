export type StrategyId = "snapshot" | "serializable" | "row_lock" | "guard_row";

export type SimulationConfig = {
  operationsPerMinute: number;
  invariantGroupCount: number;
  concurrentPairPercent: number;
  rosterSize: number;
  transactionDurationMs: number;
  retryDelayMs: number;
  runMinutes: number;
  seed: number;
};

export type StrategyMetrics = {
  totalRequests: number;
  committedTransactions: number;
  commitSuccessPercent: number;
  businessRejects: number;
  serializationAborts: number;
  retries: number;
  invariantViolations: number;
  correctnessPercent: number;
  p99LatencyMs: number;
  totalLockWaitMs: number;
  rowsLocked: number;
  guardConflicts: number;
};

export type TimelinePoint = {
  minute: number;
  commits: number;
  rejects: number;
  aborts: number;
  violations: number;
  lockWaitMs: number;
};

export type TransactionEvent = {
  time: string;
  transactionId: string;
  invariantId: string;
  actorId: string;
  snapshotVersion: number;
  readSet: string;
  writeSet: string;
  outcome: "committed" | "serialization_abort" | "business_reject";
  concurrentWith: string;
  coverageRead: number;
  coverageFinal: number;
  constraintStatus: "valid" | "violated";
  reason: string;
};

export type StrategyResult = {
  id: StrategyId;
  label: string;
  shortLabel: string;
  kicker: string;
  description: string;
  verdict: string;
  metrics: StrategyMetrics;
  timeline: TimelinePoint[];
  events: TransactionEvent[];
};

export type SimulationResult = {
  config: SimulationConfig;
  requiredCoverage: number;
  results: StrategyResult[];
};

type Pair = {
  index: number;
  startSecond: number;
  invariantId: string;
  snapshotVersion: number;
  actorA: string;
  actorB: string;
  transactionA: string;
  transactionB: string;
  durationA: number;
  durationB: number;
  overlaps: boolean;
};

const copy: Record<
  StrategyId,
  Pick<StrategyResult, "label" | "shortLabel" | "kicker" | "description" | "verdict">
> = {
  snapshot: {
    label: "Snapshot isolation",
    shortLabel: "SI",
    kicker: "Different rows",
    description: "Both transactions read the same valid snapshot and update different rows without a write conflict.",
    verdict: "Every transaction commits successfully. The cross-row invariant does not.",
  },
  serializable: {
    label: "Serializable",
    shortLabel: "SER",
    kicker: "Detect the cycle",
    description: "Read/write dependencies expose the dangerous structure and abort one transaction for retry.",
    verdict: "Correctness is restored, with retries and a higher transaction tail.",
  },
  row_lock: {
    label: "Lock the roster",
    shortLabel: "LOCK",
    kicker: "Order the reads",
    description: "Each transaction locks every row participating in the invariant before deciding.",
    verdict: "The rule holds, but the invariant’s whole read set becomes a contention boundary.",
  },
  guard_row: {
    label: "Guard row",
    shortLabel: "GUARD",
    kicker: "Materialize the rule",
    description: "Both transactions update one materialized coverage row, converting the hidden conflict into a real one.",
    verdict: "A small guard makes the invariant visible to the database and cheap to trace.",
  },
};

export const defaultConfig: SimulationConfig = {
  operationsPerMinute: 120,
  invariantGroupCount: 12,
  concurrentPairPercent: 38,
  rosterSize: 2,
  transactionDurationMs: 80,
  retryDelayMs: 24,
  runMinutes: 10,
  seed: 8642,
};

export const presets: Record<string, SimulationConfig> = {
  "night-shift": defaultConfig,
  "overlap-burst": {
    ...defaultConfig,
    operationsPerMinute: 220,
    concurrentPairPercent: 72,
    transactionDurationMs: 110,
    seed: 2017,
  },
  "wide-roster": {
    ...defaultConfig,
    operationsPerMinute: 180,
    invariantGroupCount: 30,
    rosterSize: 5,
    concurrentPairPercent: 28,
    seed: 5411,
  },
  "rare-race": {
    ...defaultConfig,
    operationsPerMinute: 300,
    invariantGroupCount: 80,
    concurrentPairPercent: 4,
    transactionDurationMs: 45,
    seed: 9907,
  },
};

function hash(value: number): number {
  let n = value | 0;
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return (n ^ (n >>> 16)) >>> 0;
}

function quantile(values: number[], percentile: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * percentile) - 1)];
}

function clock(second: number): string {
  const minute = Math.floor(second / 60);
  const sec = Math.floor(second % 60);
  return `00:${String(minute).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

function timeline(minutes: number): TimelinePoint[] {
  return Array.from({ length: minutes }, (_, minute) => ({
    minute,
    commits: 0,
    rejects: 0,
    aborts: 0,
    violations: 0,
    lockWaitMs: 0,
  }));
}

function generatePairs(config: SimulationConfig): Pair[] {
  const pairCount = Math.floor((config.operationsPerMinute * config.runMinutes) / 2);
  return Array.from({ length: pairCount }, (_, index) => {
    const group = hash(index * 17 + config.seed) % config.invariantGroupCount;
    const actorA = hash(index * 31 + config.seed) % config.rosterSize;
    const actorB =
      (actorA + 1 + (hash(index * 47 + config.seed) % (config.rosterSize - 1))) %
      config.rosterSize;
    const jitterA = (hash(index * 59 + config.seed) % 31) - 15;
    const jitterB = (hash(index * 71 + config.seed) % 31) - 15;
    return {
      index,
      startSecond: (index * 120) / config.operationsPerMinute,
      invariantId: `shift-${String(group + 1).padStart(2, "0")}`,
      snapshotVersion: index + 1001,
      actorA: `doctor-${actorA + 1}`,
      actorB: `doctor-${actorB + 1}`,
      transactionA: `tx-${String(index * 2 + 1).padStart(5, "0")}`,
      transactionB: `tx-${String(index * 2 + 2).padStart(5, "0")}`,
      durationA: Math.max(12, config.transactionDurationMs + jitterA),
      durationB: Math.max(12, config.transactionDurationMs + jitterB),
      overlaps:
        hash(index * 83 + config.seed) % 100 < config.concurrentPairPercent,
    };
  });
}

function simulateStrategy(
  id: StrategyId,
  config: SimulationConfig,
  pairs: Pair[],
  requiredCoverage: number,
): StrategyResult {
  const points = timeline(config.runMinutes);
  const events: TransactionEvent[] = [];
  const latencies: number[] = [];
  let commits = 0;
  let rejects = 0;
  let aborts = 0;
  let retries = 0;
  let violations = 0;
  let lockWaitMs = 0;
  let rowsLocked = 0;
  let guardConflicts = 0;

  const addEvent = (event: TransactionEvent) => {
    if (events.length < 140) events.push(event);
  };

  for (const pair of pairs) {
    const point = points[Math.min(points.length - 1, Math.floor(pair.startSecond / 60))];
    const finalCoverage = pair.overlaps && id === "snapshot"
      ? config.rosterSize - 2
      : requiredCoverage;

    commits += 1;
    point.commits += 1;
    latencies.push(pair.durationA);

    if (!pair.overlaps) {
      rejects += 1;
      point.rejects += 1;
      latencies.push(pair.durationB);
      continue;
    }

    if (id === "snapshot") {
      commits += 1;
      violations += 1;
      point.commits += 1;
      point.violations += 1;
      latencies.push(pair.durationB);
      for (const [transactionId, actorId, otherId] of [
        [pair.transactionA, pair.actorA, pair.transactionB],
        [pair.transactionB, pair.actorB, pair.transactionA],
      ] as const) {
        addEvent({
          time: clock(pair.startSecond),
          transactionId,
          invariantId: pair.invariantId,
          actorId,
          snapshotVersion: pair.snapshotVersion,
          readSet: `${pair.invariantId}/*`,
          writeSet: `${pair.invariantId}/${actorId}`,
          outcome: "committed",
          concurrentWith: otherId,
          coverageRead: config.rosterSize,
          coverageFinal: finalCoverage,
          constraintStatus: "violated",
          reason: "disjoint writes produced no row conflict",
        });
      }
      continue;
    }

    rejects += 1;
    point.rejects += 1;

    if (id === "serializable") {
      aborts += 1;
      retries += 1;
      point.aborts += 1;
      latencies.push(
        pair.durationB + config.retryDelayMs + config.transactionDurationMs,
      );
      addEvent({
        time: clock(pair.startSecond + pair.durationB / 1000),
        transactionId: pair.transactionB,
        invariantId: pair.invariantId,
        actorId: pair.actorB,
        snapshotVersion: pair.snapshotVersion,
        readSet: `${pair.invariantId}/*`,
        writeSet: `${pair.invariantId}/${pair.actorB}`,
        outcome: "serialization_abort",
        concurrentWith: pair.transactionA,
        coverageRead: config.rosterSize,
        coverageFinal: requiredCoverage,
        constraintStatus: "valid",
        reason: "rw-dependency cycle detected",
      });
    } else if (id === "row_lock") {
      const wait = Math.max(pair.durationA, pair.durationB);
      lockWaitMs += wait;
      rowsLocked += config.rosterSize * 2;
      point.lockWaitMs += wait;
      latencies.push(wait + pair.durationB);
      addEvent({
        time: clock(pair.startSecond + wait / 1000),
        transactionId: pair.transactionB,
        invariantId: pair.invariantId,
        actorId: pair.actorB,
        snapshotVersion: pair.snapshotVersion + 1,
        readSet: `${pair.invariantId}/* FOR UPDATE`,
        writeSet: "none",
        outcome: "business_reject",
        concurrentWith: pair.transactionA,
        coverageRead: requiredCoverage,
        coverageFinal: requiredCoverage,
        constraintStatus: "valid",
        reason: "serialized reader observed minimum coverage",
      });
    } else {
      aborts += 1;
      retries += 1;
      guardConflicts += 1;
      point.aborts += 1;
      latencies.push(
        Math.round(pair.durationB * 0.45) +
          config.retryDelayMs +
          Math.round(config.transactionDurationMs * 0.45),
      );
      addEvent({
        time: clock(pair.startSecond + pair.durationB / 2200),
        transactionId: pair.transactionB,
        invariantId: pair.invariantId,
        actorId: pair.actorB,
        snapshotVersion: pair.snapshotVersion,
        readSet: `${pair.invariantId}/coverage_guard`,
        writeSet: `${pair.invariantId}/coverage_guard`,
        outcome: "serialization_abort",
        concurrentWith: pair.transactionA,
        coverageRead: config.rosterSize,
        coverageFinal: requiredCoverage,
        constraintStatus: "valid",
        reason: "guard row write conflict",
      });
    }
  }

  const totalRequests = pairs.length * 2;
  return {
    id,
    ...copy[id],
    metrics: {
      totalRequests,
      committedTransactions: commits,
      commitSuccessPercent: Math.round((commits / totalRequests) * 10000) / 100,
      businessRejects: rejects,
      serializationAborts: aborts,
      retries,
      invariantViolations: violations,
      correctnessPercent: Math.round(((pairs.length - violations) / pairs.length) * 10000) / 100,
      p99LatencyMs: quantile(latencies, 0.99),
      totalLockWaitMs: lockWaitMs,
      rowsLocked,
      guardConflicts,
    },
    timeline: points,
    events,
  };
}

export function simulate(input: Partial<SimulationConfig> = {}): SimulationResult {
  const config = { ...defaultConfig, ...input };
  config.rosterSize = Math.max(2, config.rosterSize);
  const requiredCoverage = config.rosterSize - 1;
  const pairs = generatePairs(config);
  return {
    config,
    requiredCoverage,
    results: (["snapshot", "serializable", "row_lock", "guard_row"] as StrategyId[])
      .map((id) => simulateStrategy(id, config, pairs, requiredCoverage)),
  };
}
