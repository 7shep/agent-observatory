# Codex Prompt: Build Observatory MVP Foundation

You are helping me build an open-source project called **Observatory**.

Observatory is a local-first observability/debugging platform for AI agents. It should let developers instrument AI agents, collect telemetry events locally, and inspect agent runs in a dashboard.

The MVP must include:

1. A TypeScript SDK for emitting traces, spans, and events
2. A local collector API for ingesting and querying telemetry
3. A dashboard for viewing runs, timelines, events, LLM calls, tool calls, token usage, cost, latency, and errors
4. A basic example agent that emits telemetry

Use the `ROADMAP.md` file in this repo as the source of truth.

## Build the initial monorepo

Create this structure:

```txt
observatory/
  apps/
    dashboard/
    collector/
  packages/
    sdk/
    shared/
  examples/
    basic-agent/
  ROADMAP.md
  README.md
  package.json
  pnpm-workspace.yaml
```

Use:

- TypeScript
- pnpm workspaces
- Fastify for the collector API
- SQLite for storage
- Drizzle ORM if reasonable, otherwise a simple SQLite wrapper is fine for the first pass
- Zod for schema validation
- React dashboard with Vite or Next.js
- Tailwind CSS if easy to set up

## Phase 1: Shared schemas

In `packages/shared`, define and export:

- Trace schema/type
- Span schema/type
- Event schema/type
- Status enum/type
- Span type enum/type
- Event type enum/type

Use Zod schemas and exported TypeScript types.

Required statuses:

```txt
running
success
error
cancelled
timeout
```

Required span types:

```txt
agent
llm
tool
memory
retrieval
validation
retry
system
```

Required event types:

```txt
trace_started
trace_finished
span_started
span_finished
llm_call_started
llm_call_finished
tool_call_started
tool_call_finished
memory_lookup
retry
error
log
```

## Phase 2: Collector API

In `apps/collector`, create a local API server.

Required endpoints:

```txt
POST /api/traces
POST /api/spans
POST /api/events
GET  /api/traces
GET  /api/traces/:id
GET  /api/metrics/summary
```

For now, each trace should include its related spans and events when fetched by ID.

Use SQLite persistence. Create a simple migration/init script that creates tables for:

- traces
- spans
- events

Store `metadata` and `payload` as JSON strings if needed.

Add a dev seed script that creates a realistic example trace with:

- one agent span
- one LLM span
- one tool span
- one error event
- token usage
- cost
- latency

## Phase 3: SDK

In `packages/sdk`, implement a simple client API.

Target usage:

```ts
import { Observatory } from "@observatory/sdk";

const obs = new Observatory({
  project: "demo-agent",
  endpoint: "http://localhost:4319",
});

const trace = await obs.startTrace({ name: "demo-run" });

const planner = await trace.startSpan({
  name: "planner",
  type: "llm",
  metadata: {
    provider: "openai",
    model: "gpt-5",
  },
});

await planner.end({
  status: "success",
  inputTokens: 500,
  outputTokens: 120,
  costUsd: 0.01,
});

await trace.end({ status: "success" });
```

The SDK should:

- Generate IDs
- Track start/end times
- Calculate durationMs
- Send traces/spans/events to the collector
- Provide `logEvent`
- Provide a helper like `captureError`
- Be minimal and readable

## Phase 4: Dashboard

In `apps/dashboard`, build the MVP dashboard.

Required pages:

### Runs page

Show recent traces/runs in a table.

Columns:

- Run name
- Project
- Status
- Start time
- Duration
- Total tokens
- Estimated cost
- Error count

Clicking a run should open its trace detail page.

### Trace detail page

Show:

- Trace metadata
- Timeline of spans
- Event list
- LLM calls
- Tool calls
- Errors
- Token/cost summary
- Raw JSON inspector for clicked span/event

The timeline can be simple. It does not need advanced animations yet. A vertical ordered list with duration bars is acceptable for the first pass.

## Phase 5: Example agent

In `examples/basic-agent`, create a script that:

- Starts a trace
- Creates an agent span
- Creates an LLM span
- Creates a tool span
- Logs a normal event
- Logs an error event in one sample run
- Ends the trace

The example should work without requiring a real OpenAI or Anthropic API key. Simulate LLM/tool calls with `setTimeout` and fake token/cost metadata.

## Developer experience

Add root scripts:

```json
{
  "dev": "run collector and dashboard together if possible",
  "dev:collector": "start collector",
  "dev:dashboard": "start dashboard",
  "dev:example": "run basic agent example",
  "build": "build all packages",
  "typecheck": "typecheck all packages"
}
```

Add a README with:

- What Observatory is
- Why it exists
- Quickstart
- How to run collector
- How to run dashboard
- How to run example agent
- What the MVP currently supports

## Important implementation guidance

Keep the first pass simple. Do not over-engineer.

Do not add authentication, cloud sync, billing, RBAC, SSO, Docker, advanced replay, or complex graph visualizations yet.

Prioritize getting this loop working:

```txt
Run example agent
↓
SDK emits telemetry
↓
Collector stores telemetry
↓
Dashboard displays trace
↓
Developer can inspect what happened
```

After implementing, provide:

1. A summary of what files were created
2. Exact commands to install dependencies and run the project
3. Any known limitations or TODOs
