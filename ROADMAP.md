# Observatory Roadmap

Observatory is an open-source observability layer for AI agents. The goal is to help developers understand, debug, replay, and improve agent behavior across LLM calls, tool calls, retries, errors, token usage, and execution flows.

The long-term vision is to become the OpenTelemetry-style standard for AI agent telemetry. The MVP should prove one thing clearly: when an AI agent runs, a developer should be able to see exactly what happened.

---

## 1. Product Positioning

### One-line description

Observatory is a local-first debugging and observability platform for AI agents.

### Core promise

Instead of guessing why an agent failed, developers can inspect every step: prompts, model calls, tool calls, latency, cost, retries, errors, and execution timelines.

### Target users

- Solo developers building AI agents
- Small startup teams shipping AI workflows
- Developers using OpenAI, Anthropic, LangGraph, CrewAI, AutoGen, custom agents, or local models
- Builders who need better debugging before deploying agents to users

### Initial wedge

Start with a simple SDK + local dashboard. Developers should be able to wrap their agent code, run it locally, and immediately see traces in the dashboard.

---

## 2. MVP Scope

The MVP must include both the SDK and the dashboard.

### MVP goal

A developer can install Observatory, instrument a simple AI agent, run that agent, and view a full execution trace in a local dashboard.

### MVP user flow

```txt
npm install @observatory/sdk

↓

Instrument an agent

↓

Run the local collector/dashboard

↓

Execute the agent

↓

Open dashboard

↓

Inspect timeline, events, token usage, latency, and failures
```

---

## 3. MVP Features

### 3.1 SDK

The SDK should make it easy to emit telemetry events from an AI agent.

Required features:

- Create a trace/run
- Create spans/events under that trace
- Log LLM calls
- Log tool calls
- Log errors
- Log latency
- Log token usage when available
- Log model/provider metadata
- Send events to local collector API
- Work with plain TypeScript/Node.js first

Example API:

```ts
import { Observatory } from "@observatory/sdk";

const obs = new Observatory({
  project: "demo-agent",
  endpoint: "http://localhost:4319",
});

const trace = obs.startTrace({ name: "research-agent-run" });

const llmSpan = trace.startSpan({
  name: "planner-llm-call",
  type: "llm",
  metadata: {
    provider: "openai",
    model: "gpt-5",
  },
});

llmSpan.end({
  status: "success",
  inputTokens: 820,
  outputTokens: 210,
  costUsd: 0.014,
});

trace.end({ status: "success" });
```

Stretch SDK features:

- Wrapper helpers for OpenAI client
- Wrapper helpers for Anthropic client
- Automatic timing around async functions
- Redaction helpers for sensitive values

---

### 3.2 Collector API

The collector receives telemetry events from the SDK and stores them locally.

Required features:

- HTTP endpoint for ingesting traces/spans/events
- Local persistence with SQLite
- Basic validation of event payloads
- Query traces
- Query a single trace with all spans/events
- Query aggregate metrics

Suggested endpoints:

```txt
POST /api/traces
POST /api/spans
POST /api/events
GET  /api/traces
GET  /api/traces/:id
GET  /api/metrics/summary
```

Suggested storage:

- SQLite for local-first MVP
- Prisma or Drizzle ORM
- Later: Postgres for hosted/cloud version

---

### 3.3 Dashboard

The dashboard is part of the MVP. It should not be fancy at first, but it must make the product feel real.

Required dashboard pages:

#### Home / Runs page

Shows recent agent runs.

Columns:

- Run name
- Project
- Status
- Start time
- Duration
- Total tokens
- Estimated cost
- Error count

#### Trace detail page

Shows a single agent execution.

Required sections:

- Trace metadata
- Timeline view
- Event list
- LLM calls
- Tool calls
- Errors
- Token/cost summary

#### Timeline view

A simple horizontal or vertical timeline showing spans ordered by time.

Each item should show:

- Span name
- Type: agent, llm, tool, memory, retry, error, system
- Duration
- Status
- Start/end time

#### Event inspector

Clicking a span/event should show detailed metadata.

Useful fields:

- Prompt/input preview
- Output preview
- Tool arguments
- Tool result
- Error stack/message
- Model/provider
- Token usage
- Cost
- Raw JSON payload

#### Metrics summary

Basic cards:

- Total runs
- Success rate
- Average duration
- Total tokens
- Estimated cost
- Most common failing tool

---

## 4. Not In MVP

Avoid these until the core loop works:

- Multi-user auth
- Cloud sync
- Team workspaces
- RBAC
- SSO
- Hosted billing
- Complex graph visualization
- Prompt versioning
- Replay with deterministic re-execution
- Framework-specific integrations beyond simple examples
- AI performance advisor
- VS Code extension

These are valuable later, but they should not block the first version.

---

## 5. Suggested Tech Stack

### Monorepo

Use a TypeScript monorepo.

Suggested structure:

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

### Frontend dashboard

- Next.js or Vite + React
- Tailwind CSS
- shadcn/ui if desired
- TanStack Query for API calls
- Recharts later if useful

### Backend collector

- Node.js
- Fastify or Express
- SQLite
- Drizzle ORM or Prisma
- Zod for payload validation

### SDK

- TypeScript
- Fetch-based HTTP client
- Minimal dependencies
- Works in Node.js first

---

## 6. Data Model

### Trace

Represents one complete agent run.

Fields:

```txt
id
project
name
status
startedAt
endedAt
durationMs
metadata
createdAt
```

### Span

Represents a timed operation inside a trace.

Fields:

```txt
id
traceId
parentSpanId
name
type
status
startedAt
endedAt
durationMs
inputTokens
outputTokens
totalTokens
costUsd
metadata
createdAt
```

### Event

Represents an instant or log-style event inside a trace/span.

Fields:

```txt
id
traceId
spanId
type
level
message
payload
timestamp
createdAt
```

### Error

Errors can either be modeled as events or a separate table. For the MVP, store errors as events with `type = "error"`.

---

## 7. Event Types

Start with a small, opinionated event taxonomy.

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

Span types:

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

Statuses:

```txt
running
success
error
cancelled
timeout
```

---

## 8. Development Phases

## Phase 0: Repo Setup

Goal: create the project foundation.

Tasks:

- Set up TypeScript monorepo
- Add `apps/dashboard`
- Add `apps/collector`
- Add `packages/sdk`
- Add `packages/shared`
- Add linting/formatting
- Add basic README
- Add example agent directory

Done when:

- All packages build
- Dashboard starts
- Collector starts
- SDK package compiles

---

## Phase 1: Shared Schema

Goal: define the telemetry data model once and reuse it everywhere.

Tasks:

- Define Zod schemas for traces, spans, and events
- Export TypeScript types from `packages/shared`
- Define allowed statuses, span types, and event types
- Add validation tests

Done when:

- SDK, collector, and dashboard can import shared types
- Invalid telemetry payloads are rejected by schema validation

---

## Phase 2: Collector API

Goal: store and retrieve telemetry data locally.

Tasks:

- Create Fastify/Express server
- Add SQLite database
- Add tables for traces, spans, and events
- Add ingest endpoints
- Add query endpoints
- Add metrics summary endpoint
- Add seed/dev data script

Done when:

- Telemetry can be posted to the collector
- Recent traces can be queried
- A single trace can be loaded with its spans/events
- Metrics summary works

---

## Phase 3: SDK

Goal: make instrumentation easy.

Tasks:

- Implement `Observatory` client
- Implement `startTrace`
- Implement `startSpan`
- Implement `logEvent`
- Implement `end` methods
- Add automatic duration calculation
- Add error capture helper
- Add example usage

Done when:

- Example agent can emit trace/span/event data
- Data appears in the collector database
- SDK API feels simple enough for a developer to use quickly

---

## Phase 4: Dashboard MVP

Goal: make telemetry visible and useful.

Tasks:

- Build runs page
- Build trace detail page
- Build timeline component
- Build span/event inspector
- Build LLM calls section
- Build tool calls section
- Build error section
- Build metrics cards
- Add loading/error states

Done when:

- Developer can open dashboard and inspect a real agent run
- Clicking a run opens trace details
- Clicking a span/event shows metadata
- Token, cost, latency, and errors are visible

---

## Phase 5: Demo Agent

Goal: prove the product with a realistic example.

Tasks:

- Build `examples/basic-agent`
- Simulate or call a real LLM
- Include at least one tool call
- Include one successful run
- Include one failing run
- Include token/cost metadata
- Document how to run the demo

Done when:

- A new developer can clone the repo, run the collector, run the dashboard, execute the demo agent, and inspect the trace

---

## Phase 6: Polish for Open Source Launch

Goal: make the repo credible and easy to adopt.

Tasks:

- Improve README
- Add screenshots/GIFs
- Add quickstart guide
- Add architecture doc
- Add contributing guide
- Add issue templates
- Add license
- Add example screenshots to docs
- Add roadmap badges/status

Done when:

- The repo looks like a serious open-source project
- A developer can understand the value in under 60 seconds
- The quickstart works without confusion

---

## 9. MVP Success Criteria

The MVP is successful when a developer can:

1. Install or clone Observatory
2. Start the local collector
3. Start the dashboard
4. Instrument an example agent
5. Run the agent
6. See the run in the dashboard
7. Inspect timeline, LLM calls, tool calls, token usage, cost, latency, and errors

The MVP does not need to be production-ready. It needs to make the debugging experience immediately obvious.

---

## 10. Future Roadmap

### Near-term

- OpenAI wrapper
- Anthropic wrapper
- LangGraph integration
- Better cost calculation
- Better timeline UI
- Export traces as JSON
- Import traces from JSON
- Redaction and privacy controls

### Mid-term

- Prompt versioning
- Replay mode
- Diff runs
- Regression detection
- GitHub integration
- Slack alerts
- CI integration for agent tests
- Hosted dashboard

### Long-term

- Team workspaces
- Cloud sync
- RBAC/SSO
- AI performance advisor
- Framework plugin ecosystem
- Agent benchmark suite
- Standard telemetry protocol for agents

---

## 11. Monetization Path

Keep the core open source.

### Free/open source

- Local SDK
- Local collector
- Local dashboard
- SQLite storage
- Basic tracing
- Basic timeline
- Basic metrics

### Paid hosted version

- Cloud trace storage
- Team projects
- Shared dashboards
- Long-term retention
- Slack/GitHub alerts
- Advanced analytics
- Prompt/version history
- Multi-environment tracking

### Enterprise/self-hosted

- SSO
- RBAC
- Audit logs
- Compliance controls
- Private deployment
- Usage governance
- Organization-wide model/tool cost analytics

---

## 12. Build Philosophy

Prioritize clarity over complexity.

The first version should feel like Chrome DevTools for AI agents, not Datadog for giant companies.

Core principles:

- Local-first
- Easy to install
- Easy to instrument
- Useful after one run
- Minimal dependencies
- Open schema
- Framework-agnostic
- Dashboard included from day one

If the dashboard helps a developer answer “what did my agent just do?” then the MVP is on the right track.
