import { describe, expect, it, vi } from "vitest";
import { Observatory } from "../src/index";

describe("Observatory SDK", () => {
  it("emits traces, spans, and events with generated IDs and durations", async () => {
    const sent: Array<{ path: string; body: any }> = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      sent.push({
        path: new URL(String(url)).pathname,
        body: JSON.parse(String(init?.body))
      });

      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json" }
      });
    });

    const obs = new Observatory({
      project: "demo-agent",
      endpoint: "http://localhost:4319",
      fetch: fetchImpl
    });

    const trace = await obs.startTrace({ name: "demo-run" });
    const span = await trace.startSpan({ name: "planner", type: "llm" });
    await trace.logEvent({ type: "log", message: "planning started" });
    await span.end({ status: "success", inputTokens: 10, outputTokens: 4, costUsd: 0.001 });
    await trace.end({ status: "success" });

    expect(sent.map((item) => item.path)).toEqual([
      "/api/traces",
      "/api/events",
      "/api/spans",
      "/api/events",
      "/api/spans",
      "/api/events",
      "/api/traces",
      "/api/events"
    ]);
    expect(sent[0].body.id).toMatch(/^trace_/);
    expect(sent[2].body.id).toMatch(/^span_/);
    expect(sent[6].body.durationMs).toBeGreaterThanOrEqual(0);
  });

  it("captures errors as error events", async () => {
    const sent: Array<{ path: string; body: any }> = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      sent.push({
        path: new URL(String(url)).pathname,
        body: JSON.parse(String(init?.body))
      });

      return new Response("{}", { status: 200 });
    });

    const obs = new Observatory({
      project: "demo-agent",
      endpoint: "http://localhost:4319",
      fetch: fetchImpl
    });

    const trace = await obs.startTrace({ name: "failing-run" });
    await trace.captureError(new Error("simulated failure"));

    const errorEvent = sent.find((item) => item.body.type === "error");
    expect(errorEvent?.body.level).toBe("error");
    expect(errorEvent?.body.payload.message).toBe("simulated failure");
  });
});
