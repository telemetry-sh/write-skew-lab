"use client";

import { useMemo, useState, type CSSProperties } from "react";
import {
  defaultConfig,
  presets,
  simulate,
  type SimulationConfig,
  type StrategyId,
  type StrategyResult,
} from "@/lib/simulation";

const presetLabels: Record<string, string> = {
  "night-shift": "Night shift",
  "overlap-burst": "Overlap burst",
  "wide-roster": "Wide roster",
  "rare-race": "Rare race",
};

const colors: Record<StrategyId, string> = {
  snapshot: "#ff5d73",
  serializable: "#f6d74a",
  row_lock: "#a78bfa",
  guard_row: "#adff5c",
};

const controls: Array<{
  key: keyof SimulationConfig;
  label: string;
  min: number;
  max: number;
  step: number;
  suffix: string;
}> = [
  { key: "operationsPerMinute", label: "Off-call requests", min: 40, max: 320, step: 10, suffix: "/min" },
  { key: "invariantGroupCount", label: "Active shifts", min: 2, max: 100, step: 1, suffix: "" },
  { key: "concurrentPairPercent", label: "Concurrent pairs", min: 1, max: 90, step: 1, suffix: "%" },
  { key: "rosterSize", label: "Doctors per shift", min: 2, max: 8, step: 1, suffix: "" },
  { key: "transactionDurationMs", label: "Transaction duration", min: 20, max: 220, step: 5, suffix: "ms" },
  { key: "retryDelayMs", label: "Retry delay", min: 0, max: 120, step: 4, suffix: "ms" },
];

const query = `SELECT
  invariant_id,
  snapshot_version,
  count_if(outcome = 'committed') AS commits,
  min(coverage_final) AS final_coverage,
  array_agg(
    named_struct(
      'tx', transaction_id,
      'actor', actor_id,
      'read_set', read_set,
      'write_set', write_set,
      'outcome', outcome,
      'concurrent_with', concurrent_with
    ) ORDER BY timestamp
  ) AS transaction_path
FROM transaction_events
WHERE timestamp > now() - interval '10 minutes'
GROUP BY invariant_id, snapshot_version
HAVING commits > 1
   AND final_coverage < required_coverage
ORDER BY snapshot_version DESC;`;

function number(value: number): string {
  return new Intl.NumberFormat("en-US").format(Math.round(value));
}

function Metric({
  label,
  value,
  note,
  danger = false,
}: {
  label: string;
  value: string;
  note: string;
  danger?: boolean;
}) {
  return (
    <div className={`metric ${danger ? "danger" : ""}`}>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{note}</small>
    </div>
  );
}

function RaceDiagram() {
  return (
    <div className="race-diagram" aria-label="Two transactions read the same snapshot and commit disjoint writes that break the shared coverage invariant">
      <div className="snapshot-card">
        <span>SNAPSHOT / V1001</span>
        <strong>2 ON CALL</strong>
        <small>required coverage ≥ 1</small>
      </div>
      <div className="tx-card tx-a">
        <span>TX-A</span>
        <b>doctor-1 → off</b>
        <i>COMMITTED</i>
      </div>
      <div className="tx-card tx-b">
        <span>TX-B</span>
        <b>doctor-2 → off</b>
        <i>COMMITTED</i>
      </div>
      <div className="split left">↙</div>
      <div className="split right">↘</div>
      <div className="final-state">
        <span>FINAL COVERAGE</span>
        <strong>0</strong>
        <b>INVARIANT VIOLATED</b>
      </div>
    </div>
  );
}

function Timeline({ strategy }: { strategy: StrategyResult }) {
  const max = Math.max(
    1,
    ...strategy.timeline.map((point) =>
      Math.max(point.commits, point.rejects, point.aborts, point.violations),
    ),
  );
  return (
    <div className="timeline">
      <div className="timeline-legend">
        <span><i className="commit" /> commits</span>
        <span><i className="abort" /> aborts</span>
        <span><i className="violation" /> violations</span>
      </div>
      <div className="timeline-plot">
        {strategy.timeline.map((point) => (
          <div className="minute" key={point.minute}>
            <div className="bars">
              <i className="commit" style={{ height: `${Math.max(2, point.commits / max * 100)}%` }} />
              <i className="abort" style={{ height: `${point.aborts / max * 100}%` }} />
              <i className="violation" style={{ height: `${point.violations / max * 100}%` }} />
            </div>
            <span>{point.minute}m</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function WriteSkewLab() {
  const [config, setConfig] = useState(defaultConfig);
  const [activePreset, setActivePreset] = useState("night-shift");
  const [selectedId, setSelectedId] = useState<StrategyId>("snapshot");
  const [copied, setCopied] = useState(false);
  const simulation = useMemo(() => simulate(config), [config]);
  const selected =
    simulation.results.find((strategy) => strategy.id === selectedId) ??
    simulation.results[0];
  const evidence = selected.events.slice(-12).reverse();

  function choosePreset(id: string) {
    setActivePreset(id);
    setConfig({ ...presets[id] });
  }

  function update(key: keyof SimulationConfig, value: number) {
    setActivePreset("");
    setConfig((current) => ({ ...current, [key]: value }));
  }

  async function copyQuery() {
    await navigator.clipboard.writeText(query);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  }

  return (
    <main>
      <nav className="topbar">
        <a href="#top" className="brand"><span>WS</span><b>WRITE SKEW LAB</b></a>
        <div className="navlinks">
          <a href="#simulator">Simulator</a>
          <a href="#evidence">Evidence</a>
          <a href="#rules">Rules</a>
        </div>
        <a className="telemetry-link" href="https://telemetry.sh" target="_blank" rel="noreferrer">telemetry.sh ↗</a>
      </nav>

      <header className="hero" id="top">
        <div className="hero-copy">
          <p className="eyebrow">LAB 28 / TRANSACTION INVARIANTS</p>
          <h1>
            BOTH TRANSACTIONS
            <em>COMMITTED.</em>
            <span>THE RULE DIDN’T.</span>
          </h1>
          <p className="hero-text">
            Snapshot isolation catches writers colliding on the same row. Write
            skew happens when two valid decisions update different rows and
            become invalid only when combined.
          </p>
          <a className="hero-button" href="#simulator">Run the race ↓</a>
        </div>
        <div className="hero-panel">
          <div className="panel-strip">
            <span>SHIFT / 07</span>
            <b>ZERO WRITE CONFLICTS</b>
          </div>
          <RaceDiagram />
          <div className="panel-foot">
            <span>ROW CORRECTNESS ≠ INVARIANT CORRECTNESS</span>
            <span>SEED / {config.seed}</span>
          </div>
        </div>
      </header>

      <section className="premise">
        <p className="section-label">01 / THE ANOMALY</p>
        <div>
          <h2>Each transaction proved its own write was safe.</h2>
          <p>
            Doctor A sees two people on call and steps away. Doctor B reads the
            same snapshot and does the same. They update different rows, so both
            commits succeed. The shift ends with nobody on call.
          </p>
        </div>
        <div className="premise-proof">
          <span>DATABASE REPORTS</span>
          <strong>TX-A / COMMITTED</strong>
          <strong>TX-B / COMMITTED</strong>
          <b>INVARIANT / FAILED</b>
        </div>
      </section>

      <section className="simulator" id="simulator">
        <div className="section-head">
          <div>
            <p className="section-label">02 / SIMULATOR</p>
            <h2>Same decisions. Four concurrency controls.</h2>
          </div>
          <div className="run-spec">
            <span>REQUIRED COVERAGE</span>
            <b>{simulation.requiredCoverage} of {config.rosterSize} doctors remain on call</b>
          </div>
        </div>

        <div className="preset-bar">
          <span>SCENARIO</span>
          {Object.entries(presetLabels).map(([id, label]) => (
            <button
              type="button"
              key={id}
              className={activePreset === id ? "active" : ""}
              onClick={() => choosePreset(id)}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            className="rerun"
            onClick={() => {
              setActivePreset("");
              setConfig((current) => ({ ...current, seed: current.seed + 1 }));
            }}
          >
            NEW SEED / {config.seed}
          </button>
        </div>

        <div className="lab-grid">
          <aside className="controls">
            <div className="control-head"><b>WORKLOAD</b><span>shared by all policies</span></div>
            {controls.map((control) => (
              <label key={control.key}>
                <span>{control.label}<output>{number(config[control.key])}{control.suffix}</output></span>
                <input
                  type="range"
                  min={control.min}
                  max={control.max}
                  step={control.step}
                  value={config[control.key]}
                  aria-label={control.label}
                  onChange={(event) => update(control.key, Number(event.target.value))}
                />
              </label>
            ))}
            <div className="fixed">
              <span><b>{config.runMinutes}m</b> observation window</span>
              <span><b>{number(config.operationsPerMinute * config.runMinutes)}</b> total requests</span>
            </div>
          </aside>

          <div className="results">
            <div className="strategy-grid">
              {simulation.results.map((strategy, index) => (
                <button
                  type="button"
                  key={strategy.id}
                  aria-pressed={selectedId === strategy.id}
                  className={`strategy ${selectedId === strategy.id ? "selected" : ""}`}
                  style={{ "--accent": colors[strategy.id] } as CSSProperties}
                  onClick={() => setSelectedId(strategy.id)}
                >
                  <span className="strategy-index">0{index + 1}</span>
                  <small>{strategy.kicker}</small>
                  <h3>{strategy.label}</h3>
                  <p>{strategy.description}</p>
                  <div>
                    <span><b>{strategy.metrics.correctnessPercent.toFixed(2)}%</b> correct</span>
                    <span><b>{number(strategy.metrics.invariantViolations)}</b> violations</span>
                  </div>
                </button>
              ))}
            </div>

            <article className="selected-result" style={{ "--accent": colors[selected.id] } as CSSProperties}>
              <div className="result-head">
                <div>
                  <span>SELECTED / {selected.shortLabel}</span>
                  <h3>{selected.label}</h3>
                  <p>{selected.verdict}</p>
                </div>
                <b className={selected.metrics.invariantViolations ? "unsafe" : ""}>
                  {selected.metrics.invariantViolations ? "RULE BROKEN" : "INVARIANT HELD"}
                </b>
              </div>
              <div className="metrics">
                <Metric
                  label="Correct scenarios"
                  value={`${selected.metrics.correctnessPercent.toFixed(2)}%`}
                  note={`${number(selected.metrics.invariantViolations)} invalid final states`}
                  danger={selected.metrics.invariantViolations > 0}
                />
                <Metric
                  label="Commit success"
                  value={`${selected.metrics.commitSuccessPercent.toFixed(2)}%`}
                  note={`${number(selected.metrics.committedTransactions)} transactions committed`}
                />
                <Metric
                  label="Transaction p99"
                  value={`${number(selected.metrics.p99LatencyMs)}ms`}
                  note={`${number(selected.metrics.businessRejects)} decisions refused`}
                  danger={selected.metrics.p99LatencyMs > 170}
                />
                <Metric
                  label="Serialization aborts"
                  value={number(selected.metrics.serializationAborts)}
                  note={`${number(selected.metrics.retries)} retry attempts`}
                />
                <Metric
                  label="Lock wait"
                  value={`${number(selected.metrics.totalLockWaitMs)}ms`}
                  note={`${number(selected.metrics.rowsLocked)} rows locked`}
                  danger={selected.metrics.totalLockWaitMs > 0}
                />
                <Metric
                  label="Guard conflicts"
                  value={number(selected.metrics.guardConflicts)}
                  note="hidden conflicts materialized"
                />
              </div>
              <Timeline strategy={selected} />
            </article>
          </div>
        </div>
      </section>

      <section className="evidence" id="evidence">
        <div className="section-head evidence-head">
          <div>
            <p className="section-label">03 / EVENT EVIDENCE</p>
            <h2>Join transactions by the rule they shared.</h2>
          </div>
          <p>
            A transaction trace ends at commit. The incident begins when two
            committed traces are grouped by invariant and snapshot version.
          </p>
        </div>

        <div className="evidence-grid">
          <div className="event-panel">
            <div className="event-title"><span>TRANSACTION EVENTS / {selected.shortLabel}</span><b>{evidence.length} RECENT</b></div>
            <div className="event-table" role="table" aria-label="Transaction invariant events">
              <div className="event-row event-header" role="row">
                <span>TIME</span><span>TX</span><span>INVARIANT</span><span>SNAPSHOT</span><span>OUTCOME</span><span>FINAL</span><span>REASON</span>
              </div>
              {evidence.length ? evidence.map((event, index) => (
                <div className="event-row" role="row" key={`${event.transactionId}-${index}`}>
                  <span>{event.time}</span>
                  <span>{event.transactionId}</span>
                  <span>{event.invariantId}</span>
                  <span>v{event.snapshotVersion}</span>
                  <span className={event.constraintStatus === "violated" ? "event-bad" : "event-good"}>
                    {event.outcome.replaceAll("_", " ")}
                  </span>
                  <span>{event.coverageFinal}/{simulation.requiredCoverage}</span>
                  <span title={event.reason}>{event.reason}</span>
                </div>
              )) : (
                <div className="empty">No dangerous overlap events for this policy and seed.</div>
              )}
            </div>
          </div>

          <div className="query-card">
            <div><span>TELEMETRY.SH QUERY</span><button type="button" onClick={copyQuery}>{copied ? "COPIED" : "COPY SQL"}</button></div>
            <pre><code>{query}</code></pre>
            <aside>
              <b>KEEP THE INVARIANT DIMENSIONS</b>
              <p>
                <code>invariant_id</code><code>snapshot_version</code><code>transaction_id</code>
                <code>read_set</code><code>write_set</code><code>concurrent_with</code>
              </p>
            </aside>
          </div>
        </div>
      </section>

      <section className="rules" id="rules">
        <p className="section-label">04 / FIELD RULES</p>
        <div className="rule-grid">
          <article><span>01</span><h3>Row validity is not system validity.</h3><p>Constraints spanning rows can fail even when every individual row and transaction is valid.</p></article>
          <article><span>02</span><h3>Successful commits are not proof.</h3><p>Group commits that read the same invariant snapshot before calling the outcome correct.</p></article>
          <article><span>03</span><h3>Materialize hidden conflicts.</h3><p>A guard row turns a logical invariant into a database-visible write conflict.</p></article>
          <article><span>04</span><h3>Emit read and write sets.</h3><p>Preserve the invariant identity, snapshot version, dependencies, outcome, and retry lineage.</p></article>
        </div>
      </section>

      <section className="cta">
        <p>TWO GREEN TRACES. ONE INVALID STATE.</p>
        <h2>Telemetry should keep the relationship.</h2>
        <span>
          Query transaction events at the invariant level without flattening
          away the snapshot and concurrency evidence that explains the failure.
        </span>
        <a href="https://telemetry.sh" target="_blank" rel="noreferrer">Explore telemetry.sh ↗</a>
      </section>

      <footer>
        <b>WRITE SKEW LAB</b>
        <span>Seeded teaching model — not a database benchmark.</span>
        <a href="https://github.com/telemetry-sh/write-skew-lab" target="_blank" rel="noreferrer">SOURCE ↗</a>
      </footer>
    </main>
  );
}
