import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { createDatabase } from "../src/db";

describe("collector API", () => {
  let app: Awaited<ReturnType<typeof createApp>>;
  let db: ReturnType<typeof createDatabase>;

  beforeEach(async () => {
    const dir = mkdtempSync(join(tmpdir(), "observatory-test-"));
    db = createDatabase(join(dir, "observatory.db"));
    app = await createApp({ db });
  });

  afterEach(async () => {
    await app.close();
    db.close();
  });

  it("ingests and fetches a trace with spans and events", async () => {
    await app.inject({
      method: "POST",
      url: "/api/traces",
      payload: {
        id: "trace_test",
        project: "demo-agent",
        name: "demo-run",
        status: "running",
        startedAt: "2026-07-08T16:00:00.000Z"
      }
    });

    await app.inject({
      method: "POST",
      url: "/api/spans",
      payload: {
        id: "span_test",
        traceId: "trace_test",
        name: "planner",
        type: "llm",
        status: "success",
        startedAt: "2026-07-08T16:00:00.000Z",
        endedAt: "2026-07-08T16:00:01.000Z",
        durationMs: 1000,
        inputTokens: 50,
        outputTokens: 10,
        totalTokens: 60,
        costUsd: 0.002
      }
    });

    await app.inject({
      method: "POST",
      url: "/api/events",
      payload: {
        id: "event_test",
        traceId: "trace_test",
        spanId: "span_test",
        type: "error",
        level: "error",
        message: "simulated error",
        payload: { message: "simulated error" },
        timestamp: "2026-07-08T16:00:01.100Z"
      }
    });

    const response = await app.inject({
      method: "GET",
      url: "/api/traces/trace_test"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      id: "trace_test",
      spans: [{ id: "span_test", totalTokens: 60 }],
      events: [{ id: "event_test", type: "error" }]
    });
  });

  it("returns aggregate metrics", async () => {
    await app.inject({
      method: "POST",
      url: "/api/traces",
      payload: {
        id: "trace_metrics",
        project: "demo-agent",
        name: "metrics-run",
        status: "success",
        startedAt: "2026-07-08T16:00:00.000Z",
        endedAt: "2026-07-08T16:00:02.000Z",
        durationMs: 2000
      }
    });

    const response = await app.inject({
      method: "GET",
      url: "/api/metrics/summary"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      totalRuns: 1,
      successRate: 1
    });
  });

  it("does not double count span usage when a trace has multiple events", async () => {
    await app.inject({
      method: "POST",
      url: "/api/traces",
      payload: {
        id: "trace_usage",
        project: "demo-agent",
        name: "usage-run",
        status: "success",
        startedAt: "2026-07-08T16:00:00.000Z",
        endedAt: "2026-07-08T16:00:01.000Z",
        durationMs: 1000
      }
    });

    await app.inject({
      method: "POST",
      url: "/api/spans",
      payload: {
        id: "span_usage",
        traceId: "trace_usage",
        name: "planner",
        type: "llm",
        status: "success",
        startedAt: "2026-07-08T16:00:00.000Z",
        endedAt: "2026-07-08T16:00:01.000Z",
        durationMs: 1000,
        inputTokens: 50,
        outputTokens: 10,
        totalTokens: 60,
        costUsd: 0.002
      }
    });

    for (const eventId of ["event_usage_1", "event_usage_2"]) {
      await app.inject({
        method: "POST",
        url: "/api/events",
        payload: {
          id: eventId,
          traceId: "trace_usage",
          type: "log",
          level: "info",
          message: "event",
          payload: {},
          timestamp: "2026-07-08T16:00:01.100Z"
        }
      });
    }

    const response = await app.inject({
      method: "GET",
      url: "/api/traces"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()[0]).toMatchObject({
      id: "trace_usage",
      totalTokens: 60,
      estimatedCostUsd: 0.002,
      errorCount: 0,
      spanCount: 1
    });
  });
});
