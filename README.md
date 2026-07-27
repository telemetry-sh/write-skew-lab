# Write Skew Lab

Two transactions read the same valid snapshot, update different rows, and both
commit. The database reports success while the rule those rows share becomes
false.

Write Skew Lab is a deterministic, interactive simulator for that transaction
anomaly. It compares four ways to handle the same workload:

- **Snapshot isolation** lets disjoint writes commit and can violate the
  cross-row invariant.
- **Serializable isolation** detects the dangerous structure and retries one
  side of the race.
- **Lock the roster** preserves the invariant by locking every row involved in
  the rule, at the cost of waiting.
- **Guard row** materializes the rule as one contended record so ordinary write
  conflict detection can see it.

The lab is designed to show why successful commit counters are not enough. The
useful telemetry is the relationship between transactions that read the same
logical rule.

## Run locally

Requires Node.js 22.13 or newer.

```bash
npm install
npm run dev
```

Open <http://localhost:3000>.

## Verify

```bash
npm run check
```

The check runs TypeScript, ESLint, deterministic simulation tests, a production
build, and rendered HTML/API tests.

## Telemetry model

Keep these fields on transaction spans or structured events:

| Field | Why it matters |
| --- | --- |
| `invariant_id` | Joins transactions that participated in the same rule |
| `snapshot_version` | Shows that both decisions came from the same prior state |
| `transaction_id` | Identifies each attempt across retries |
| `actor_id` | Names the row or entity the transaction changed |
| `read_set` / `write_set` | Exposes disjoint writes over a shared read dependency |
| `outcome` | Distinguishes commit, serialization abort, and retry |
| `concurrent_with` | Makes the race explicit |
| `coverage_final` | Records whether the invariant still held after the pair |

An investigation can then group by `invariant_id` and `snapshot_version`, sort by
transaction time, and compare the combined write set with the final invariant
state. That is the evidence an aggregate “commit success rate” discards.

## Model boundaries

This is an explanatory workload model, not a database benchmark. It assumes a
two-member roster with at least one member required to remain active. Timings,
conflict rates, lock waits, and retry costs are deterministic approximations
chosen to make the trade-offs inspectable. Production behavior depends on the
database, isolation implementation, transaction shape, hot-key distribution,
and retry policy.

## Built with

- Next.js-compatible App Router via [vinext](https://github.com/cloudflare/vinext)
- TypeScript and React
- A deterministic seeded simulation with no external services

## License

MIT
