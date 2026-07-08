# Observatory

Observatory is a local-first observability and debugging platform for AI agents.

It gives developers a simple loop: instrument an agent, emit local telemetry, store it in SQLite, and inspect the run in a dashboard. The MVP is focused on answering one question clearly: what did my agent just do?

## What Is Included

- TypeScript SDK for traces, spans, and events
- Fastify collector API on `http://localhost:4319`
- SQLite persistence using Node's built-in SQLite module
- Shared Zod schemas for telemetry validation
- React + Vite dashboard on `http://localhost:5173`
- Simulated basic agent example with LLM and tool spans

## Quickstart

This repo uses pnpm workspaces through Corepack.

```bash
corepack prepare pnpm@10.14.0 --activate
corepack pnpm install
corepack pnpm build
```

Start the collector:

```bash
corepack pnpm dev:collector
```

In another terminal, start the dashboard:

```bash
corepack pnpm dev:dashboard
```

In a third terminal, emit demo telemetry:

```bash
corepack pnpm dev:example
```

Open the dashboard at:

```txt
http://localhost:5173
```

You can also seed a deterministic demo trace:

```bash
corepack pnpm seed
```

## Scripts

```bash
corepack pnpm dev            # collector and dashboard together
corepack pnpm dev:collector  # local telemetry collector
corepack pnpm dev:dashboard  # Vite dashboard
corepack pnpm dev:example    # simulated basic agent
corepack pnpm seed           # create one seeded trace
corepack pnpm test           # shared, SDK, and collector tests
corepack pnpm typecheck      # TypeScript checks
corepack pnpm build          # build all packages/apps
```

## SDK Example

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

## Collector API

```txt
POST /api/traces
POST /api/spans
POST /api/events
GET  /api/traces
GET  /api/traces/:id
GET  /api/metrics/summary
```

The collector stores local data in `apps/collector/data/observatory.db` by default. Set `OBSERVATORY_DB_PATH` to override the database location.

## MVP Capabilities

- Run list with status, project, start time, duration, tokens, cost, and error count
- Trace detail with metadata, span timeline, events, LLM calls, tool calls, errors, and raw JSON inspection
- SDK-generated IDs, timestamps, durations, token totals, cost, logs, and error capture
- Zod validation at shared schema and collector boundaries
- Local SQLite storage only

## Current Limitations

- Node's built-in `node:sqlite` API is still marked experimental in Node 22.
- No authentication, cloud sync, RBAC, billing, SSO, replay, or graph visualization.
- The dashboard is polling/manual refresh only.
- Cost values are emitted by callers; Observatory does not calculate provider pricing yet.
- The example agent simulates LLM/tool work and does not call real model APIs.
