import { createDatabase } from "./db.js";

const db = createDatabase();
const startedAt = new Date(Date.now() - 12_500);
const llmStartedAt = new Date(startedAt.getTime() + 650);
const toolStartedAt = new Date(startedAt.getTime() + 3_100);
const endedAt = new Date();

db.upsertTrace({
  id: "trace_seed_demo",
  project: "demo-agent",
  name: "seeded research run",
  status: "error",
  startedAt: startedAt.toISOString(),
  endedAt: endedAt.toISOString(),
  durationMs: endedAt.getTime() - startedAt.getTime(),
  metadata: {
    environment: "local",
    input: "Find the latest billing anomaly"
  }
});

db.upsertSpan({
  id: "span_seed_agent",
  traceId: "trace_seed_demo",
  name: "agent orchestration",
  type: "agent",
  status: "error",
  startedAt: startedAt.toISOString(),
  endedAt: endedAt.toISOString(),
  durationMs: endedAt.getTime() - startedAt.getTime(),
  metadata: {
    agent: "basic-agent",
    strategy: "plan-then-act"
  }
});

db.upsertSpan({
  id: "span_seed_llm",
  traceId: "trace_seed_demo",
  parentSpanId: "span_seed_agent",
  name: "planner model call",
  type: "llm",
  status: "success",
  startedAt: llmStartedAt.toISOString(),
  endedAt: new Date(llmStartedAt.getTime() + 1_840).toISOString(),
  durationMs: 1840,
  inputTokens: 620,
  outputTokens: 180,
  totalTokens: 800,
  costUsd: 0.012,
  metadata: {
    provider: "openai",
    model: "gpt-5",
    promptPreview: "You are planning a billing anomaly investigation."
  }
});

db.upsertSpan({
  id: "span_seed_tool",
  traceId: "trace_seed_demo",
  parentSpanId: "span_seed_agent",
  name: "query_billing_events",
  type: "tool",
  status: "error",
  startedAt: toolStartedAt.toISOString(),
  endedAt: new Date(toolStartedAt.getTime() + 930).toISOString(),
  durationMs: 930,
  metadata: {
    tool: "query_billing_events",
    args: { customerId: "cus_demo_123" }
  }
});

db.insertEvent({
  id: "event_seed_error",
  traceId: "trace_seed_demo",
  spanId: "span_seed_tool",
  type: "error",
  level: "error",
  message: "Billing event query timed out",
  payload: {
    name: "TimeoutError",
    message: "Billing event query timed out after 900ms",
    stack: "TimeoutError: Billing event query timed out"
  },
  timestamp: new Date(toolStartedAt.getTime() + 940).toISOString()
});

db.close();
console.log("Seeded Observatory demo trace into the local SQLite database.");
