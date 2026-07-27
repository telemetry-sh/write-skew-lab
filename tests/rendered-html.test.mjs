import assert from "node:assert/strict";
import test from "node:test";

async function render(path = "/") {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}-${path}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request(`http://localhost${path}`, {
      headers: { accept: path === "/" ? "text/html" : "application/json" },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
      IMAGES: {
        input() {
          throw new Error("Image optimization is not used by these tests");
        },
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );
}

test("server-renders the complete write skew lab", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /Write Skew Lab/);
  assert.match(html, /BOTH TRANSACTIONS/);
  assert.match(html, /THE RULE DIDN’T\./);
  assert.match(html, /Snapshot isolation/);
  assert.match(html, /Serializable/);
  assert.match(html, /Lock the roster/);
  assert.match(html, /Guard row/);
  assert.match(html, /Join transactions by the rule they shared/);
  assert.match(html, /Telemetry should keep the relationship/);
  assert.match(html, /og\.png/);
  assert.doesNotMatch(html, /Your site is taking shape|Building your site|vinext-starter/);
});

test("simulation API exposes every strategy and the expected paradox", async () => {
  const response = await render("/api/simulate");
  assert.equal(response.status, 200);

  const payload = await response.json();
  assert.equal(payload.config.seed, 8642);
  assert.equal(payload.results.length, 4);

  const snapshot = payload.results.find((result) => result.id === "snapshot");
  const serializable = payload.results.find((result) => result.id === "serializable");
  const guard = payload.results.find((result) => result.id === "guard_row");

  assert.ok(snapshot.metrics.invariantViolations > 0);
  assert.equal(serializable.metrics.invariantViolations, 0);
  assert.equal(guard.metrics.invariantViolations, 0);
  assert.ok(guard.metrics.guardConflicts > 0);
});
