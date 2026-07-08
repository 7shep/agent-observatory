import { describe, expect, it } from "vitest";
import {
  eventSchema,
  eventTypes,
  spanSchema,
  spanTypes,
  statuses,
  traceSchema
} from "../src/index";

describe("shared schemas", () => {
  it("accepts valid trace, span, and event payloads", () => {
    expect(
      traceSchema.parse({
        id: "trace_1",
        project: "demo-agent",
        name: "demo-run",
        status: "running",
        startedAt: "2026-07-08T16:00:00.000Z",
        metadata: { environment: "local" }
      })
    ).toMatchObject({ id: "trace_1", project: "demo-agent" });

    expect(
      spanSchema.parse({
        id: "span_1",
        traceId: "trace_1",
        name: "planner",
        type: "llm",
        status: "success",
        startedAt: "2026-07-08T16:00:00.000Z",
        endedAt: "2026-07-08T16:00:01.200Z",
        durationMs: 1200,
        inputTokens: 500,
        outputTokens: 120,
        totalTokens: 620,
        costUsd: 0.01,
        metadata: { model: "gpt-5" }
      })
    ).toMatchObject({ totalTokens: 620, type: "llm" });

    expect(
      eventSchema.parse({
        id: "event_1",
        traceId: "trace_1",
        spanId: "span_1",
        type: "error",
        level: "error",
        message: "Tool failed",
        payload: { code: "TOOL_FAILED" },
        timestamp: "2026-07-08T16:00:01.300Z"
      })
    ).toMatchObject({ type: "error", level: "error" });
  });

  it("rejects unknown enum values", () => {
    expect(() =>
      traceSchema.parse({
        id: "trace_1",
        project: "demo-agent",
        name: "demo-run",
        status: "done",
        startedAt: "2026-07-08T16:00:00.000Z"
      })
    ).toThrow();

    expect(statuses).toContain("timeout");
    expect(spanTypes).toContain("retrieval");
    expect(eventTypes).toContain("tool_call_finished");
  });
});
