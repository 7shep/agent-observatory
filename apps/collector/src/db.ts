import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import type { MetricsSummary, Span, TelemetryEvent, Trace, TraceSummary, TraceWithChildren } from "@observatory/shared";

type Row = Record<string, unknown>;

export type ObservatoryDatabase = ReturnType<typeof createDatabase>;

const appDir = dirname(fileURLToPath(import.meta.url));
const defaultDbPath = join(appDir, "..", "data", "observatory.db");

export function createDatabase(filename = process.env.OBSERVATORY_DB_PATH ?? defaultDbPath) {
  mkdirSync(dirname(filename), { recursive: true });
  const sqlite = new DatabaseSync(filename);
  sqlite.exec("PRAGMA foreign_keys = ON;");
  sqlite.exec("PRAGMA journal_mode = WAL;");
  migrate(sqlite);

  return {
    upsertTrace(trace: Trace) {
      sqlite
        .prepare(
          `
          INSERT INTO traces (id, project, name, status, started_at, ended_at, duration_ms, metadata, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')))
          ON CONFLICT(id) DO UPDATE SET
            project = excluded.project,
            name = excluded.name,
            status = excluded.status,
            started_at = excluded.started_at,
            ended_at = excluded.ended_at,
            duration_ms = excluded.duration_ms,
            metadata = excluded.metadata
        `
        )
        .run(
          trace.id,
          trace.project,
          trace.name,
          trace.status,
          trace.startedAt,
          trace.endedAt ?? null,
          trace.durationMs ?? null,
          stringify(trace.metadata),
          trace.createdAt ?? null
        );

      return this.getTrace(trace.id);
    },

    upsertSpan(span: Span) {
      sqlite
        .prepare(
          `
          INSERT INTO spans (
            id, trace_id, parent_span_id, name, type, status, started_at, ended_at,
            duration_ms, input_tokens, output_tokens, total_tokens, cost_usd, metadata, created_at
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')))
          ON CONFLICT(id) DO UPDATE SET
            trace_id = excluded.trace_id,
            parent_span_id = excluded.parent_span_id,
            name = excluded.name,
            type = excluded.type,
            status = excluded.status,
            started_at = excluded.started_at,
            ended_at = excluded.ended_at,
            duration_ms = excluded.duration_ms,
            input_tokens = excluded.input_tokens,
            output_tokens = excluded.output_tokens,
            total_tokens = excluded.total_tokens,
            cost_usd = excluded.cost_usd,
            metadata = excluded.metadata
        `
        )
        .run(
          span.id,
          span.traceId,
          span.parentSpanId ?? null,
          span.name,
          span.type,
          span.status,
          span.startedAt,
          span.endedAt ?? null,
          span.durationMs ?? null,
          span.inputTokens ?? null,
          span.outputTokens ?? null,
          span.totalTokens ?? null,
          span.costUsd ?? null,
          stringify(span.metadata),
          span.createdAt ?? null
        );

      return this.getSpan(span.id);
    },

    insertEvent(event: TelemetryEvent) {
      sqlite
        .prepare(
          `
          INSERT INTO events (id, trace_id, span_id, type, level, message, payload, timestamp, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')))
          ON CONFLICT(id) DO UPDATE SET
            trace_id = excluded.trace_id,
            span_id = excluded.span_id,
            type = excluded.type,
            level = excluded.level,
            message = excluded.message,
            payload = excluded.payload,
            timestamp = excluded.timestamp
        `
        )
        .run(
          event.id,
          event.traceId,
          event.spanId ?? null,
          event.type,
          event.level,
          event.message ?? null,
          stringify(event.payload),
          event.timestamp,
          event.createdAt ?? null
        );

      return this.getEvent(event.id);
    },

    listTraces(): TraceSummary[] {
      const rows = sqlite
        .prepare(
          `
          SELECT
            t.*,
            COALESCE(span_usage.total_tokens, 0) AS total_tokens,
            COALESCE(span_usage.estimated_cost_usd, 0) AS estimated_cost_usd,
            COALESCE(span_usage.span_count, 0) AS span_count,
            COALESCE(event_counts.error_count, 0) AS error_count
          FROM traces t
          LEFT JOIN (
            SELECT
              trace_id,
              COALESCE(SUM(total_tokens), 0) AS total_tokens,
              COALESCE(SUM(cost_usd), 0) AS estimated_cost_usd,
              COUNT(*) AS span_count
            FROM spans
            GROUP BY trace_id
          ) span_usage ON span_usage.trace_id = t.id
          LEFT JOIN (
            SELECT trace_id, COUNT(*) AS error_count
            FROM events
            WHERE type = 'error'
            GROUP BY trace_id
          ) event_counts ON event_counts.trace_id = t.id
          ORDER BY t.started_at DESC
        `
        )
        .all() as Row[];

      return rows.map(rowToTraceSummary);
    },

    getTrace(id: string): TraceWithChildren | null {
      const traceRow = sqlite.prepare("SELECT * FROM traces WHERE id = ?").get(id) as Row | undefined;
      if (!traceRow) {
        return null;
      }

      const spanRows = sqlite.prepare("SELECT * FROM spans WHERE trace_id = ? ORDER BY started_at ASC").all(id) as Row[];
      const eventRows = sqlite.prepare("SELECT * FROM events WHERE trace_id = ? ORDER BY timestamp ASC").all(id) as Row[];

      return {
        ...rowToTrace(traceRow),
        spans: spanRows.map(rowToSpan),
        events: eventRows.map(rowToEvent)
      };
    },

    getSpan(id: string): Span | null {
      const row = sqlite.prepare("SELECT * FROM spans WHERE id = ?").get(id) as Row | undefined;
      return row ? rowToSpan(row) : null;
    },

    getEvent(id: string): TelemetryEvent | null {
      const row = sqlite.prepare("SELECT * FROM events WHERE id = ?").get(id) as Row | undefined;
      return row ? rowToEvent(row) : null;
    },

    getMetricsSummary(): MetricsSummary {
      const totals = sqlite
        .prepare(
          `
          SELECT
            COUNT(*) AS total_runs,
            COALESCE(AVG(CASE WHEN status = 'success' THEN 1.0 ELSE 0.0 END), 0) AS success_rate,
            COALESCE(AVG(duration_ms), 0) AS average_duration_ms
          FROM traces
        `
        )
        .get() as Row;

      const usage = sqlite
        .prepare(
          `
          SELECT
            COALESCE(SUM(total_tokens), 0) AS total_tokens,
            COALESCE(SUM(cost_usd), 0) AS estimated_cost_usd
          FROM spans
        `
        )
        .get() as Row;

      const errorCount = sqlite.prepare("SELECT COUNT(*) AS count FROM events WHERE type = 'error'").get() as Row;
      const failingTool = sqlite
        .prepare(
          `
          SELECT name, COUNT(*) AS count
          FROM spans
          WHERE type = 'tool' AND status = 'error'
          GROUP BY name
          ORDER BY count DESC, name ASC
          LIMIT 1
        `
        )
        .get() as Row | undefined;

      return {
        totalRuns: Number(totals.total_runs ?? 0),
        successRate: Number(totals.success_rate ?? 0),
        averageDurationMs: Number(totals.average_duration_ms ?? 0),
        totalTokens: Number(usage.total_tokens ?? 0),
        estimatedCostUsd: Number(usage.estimated_cost_usd ?? 0),
        errorCount: Number(errorCount.count ?? 0),
        mostCommonFailingTool: typeof failingTool?.name === "string" ? failingTool.name : null
      };
    },

    close() {
      sqlite.close();
    }
  };
}

function migrate(sqlite: DatabaseSync) {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS traces (
      id TEXT PRIMARY KEY,
      project TEXT NOT NULL,
      name TEXT NOT NULL,
      status TEXT NOT NULL,
      started_at TEXT NOT NULL,
      ended_at TEXT,
      duration_ms REAL,
      metadata TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS spans (
      id TEXT PRIMARY KEY,
      trace_id TEXT NOT NULL,
      parent_span_id TEXT,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      status TEXT NOT NULL,
      started_at TEXT NOT NULL,
      ended_at TEXT,
      duration_ms REAL,
      input_tokens REAL,
      output_tokens REAL,
      total_tokens REAL,
      cost_usd REAL,
      metadata TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (trace_id) REFERENCES traces(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      trace_id TEXT NOT NULL,
      span_id TEXT,
      type TEXT NOT NULL,
      level TEXT NOT NULL DEFAULT 'info',
      message TEXT,
      payload TEXT NOT NULL DEFAULT '{}',
      timestamp TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (trace_id) REFERENCES traces(id) ON DELETE CASCADE,
      FOREIGN KEY (span_id) REFERENCES spans(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_spans_trace_id ON spans(trace_id);
    CREATE INDEX IF NOT EXISTS idx_events_trace_id ON events(trace_id);
    CREATE INDEX IF NOT EXISTS idx_events_span_id ON events(span_id);
    CREATE INDEX IF NOT EXISTS idx_traces_started_at ON traces(started_at);
  `);
}

function rowToTrace(row: Row): Trace {
  return {
    id: String(row.id),
    project: String(row.project),
    name: String(row.name),
    status: row.status as Trace["status"],
    startedAt: String(row.started_at),
    endedAt: nullableString(row.ended_at),
    durationMs: nullableNumber(row.duration_ms),
    metadata: parseJsonObject(row.metadata),
    createdAt: String(row.created_at)
  };
}

function rowToTraceSummary(row: Row): TraceSummary {
  return {
    ...rowToTrace(row),
    totalTokens: Number(row.total_tokens ?? 0),
    estimatedCostUsd: Number(row.estimated_cost_usd ?? 0),
    errorCount: Number(row.error_count ?? 0),
    spanCount: Number(row.span_count ?? 0)
  };
}

function rowToSpan(row: Row): Span {
  return {
    id: String(row.id),
    traceId: String(row.trace_id),
    parentSpanId: nullableString(row.parent_span_id),
    name: String(row.name),
    type: row.type as Span["type"],
    status: row.status as Span["status"],
    startedAt: String(row.started_at),
    endedAt: nullableString(row.ended_at),
    durationMs: nullableNumber(row.duration_ms),
    inputTokens: nullableNumber(row.input_tokens),
    outputTokens: nullableNumber(row.output_tokens),
    totalTokens: nullableNumber(row.total_tokens),
    costUsd: nullableNumber(row.cost_usd),
    metadata: parseJsonObject(row.metadata),
    createdAt: String(row.created_at)
  };
}

function rowToEvent(row: Row): TelemetryEvent {
  return {
    id: String(row.id),
    traceId: String(row.trace_id),
    spanId: nullableString(row.span_id),
    type: row.type as TelemetryEvent["type"],
    level: row.level as TelemetryEvent["level"],
    message: nullableString(row.message) ?? undefined,
    payload: parseJsonObject(row.payload),
    timestamp: String(row.timestamp),
    createdAt: String(row.created_at)
  };
}

function stringify(value: unknown): string {
  return JSON.stringify(value ?? {});
}

function parseJsonObject(value: unknown): Record<string, unknown> {
  if (typeof value !== "string") {
    return {};
  }

  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function nullableString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function nullableNumber(value: unknown): number | null {
  return typeof value === "number" ? value : null;
}
