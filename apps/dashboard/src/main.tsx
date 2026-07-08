import { StrictMode, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import type { MetricsSummary, Span, TelemetryEvent, TraceSummary, TraceWithChildren } from "@observatory/shared";
import "./styles.css";

type InspectorItem =
  | { kind: "span"; data: Span }
  | { kind: "event"; data: TelemetryEvent }
  | null;

const apiBase = "";

function App() {
  const [traces, setTraces] = useState<TraceSummary[]>([]);
  const [metrics, setMetrics] = useState<MetricsSummary | null>(null);
  const [selectedTraceId, setSelectedTraceId] = useState<string | null>(() => getTraceIdFromHash());
  const [selectedTrace, setSelectedTrace] = useState<TraceWithChildren | null>(null);
  const [selectedItem, setSelectedItem] = useState<InspectorItem>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadRuns() {
    setError(null);
    const [traceResponse, metricsResponse] = await Promise.all([
      fetch(`${apiBase}/api/traces`),
      fetch(`${apiBase}/api/metrics/summary`)
    ]);

    if (!traceResponse.ok || !metricsResponse.ok) {
      throw new Error("Unable to load Observatory data. Is the collector running?");
    }

    setTraces(await traceResponse.json());
    setMetrics(await metricsResponse.json());
  }

  useEffect(() => {
    setLoading(true);
    loadRuns()
      .catch((loadError) => setError(loadError instanceof Error ? loadError.message : String(loadError)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedTraceId) {
      setSelectedTrace(null);
      setSelectedItem(null);
      return;
    }

    fetch(`${apiBase}/api/traces/${selectedTraceId}`)
      .then((response) => {
        if (!response.ok) {
          throw new Error("Trace not found");
        }
        return response.json();
      })
      .then((trace: TraceWithChildren) => {
        setSelectedTrace(trace);
        setSelectedItem(null);
      })
      .catch((loadError) => setError(loadError instanceof Error ? loadError.message : String(loadError)));
  }, [selectedTraceId]);

  const activeTrace = selectedTrace;

  return (
    <main className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">Observatory</p>
          <h1>Agent runs</h1>
        </div>
        <div className="topbar-actions">
          <button
            className="button secondary"
            onClick={() => {
              window.location.hash = "";
              setSelectedTraceId(null);
              void loadRuns();
            }}
          >
            Runs
          </button>
          <button className="button" onClick={() => void loadRuns()}>
            Refresh
          </button>
        </div>
      </header>

      {error ? <div className="notice error">{error}</div> : null}

      {metrics ? <MetricsCards metrics={metrics} /> : null}

      {loading ? (
        <div className="panel skeleton">Loading recent runs...</div>
      ) : activeTrace ? (
        <TraceDetail trace={activeTrace} selectedItem={selectedItem} onSelectItem={setSelectedItem} />
      ) : (
        <RunsTable
          traces={traces}
          onSelect={(id) => {
            window.location.hash = `trace/${id}`;
            setSelectedTraceId(id);
          }}
        />
      )}
    </main>
  );
}

function MetricsCards({ metrics }: { metrics: MetricsSummary }) {
  return (
    <section className="metrics-grid">
      <Metric label="Runs" value={metrics.totalRuns.toLocaleString()} />
      <Metric label="Success rate" value={`${Math.round(metrics.successRate * 100)}%`} />
      <Metric label="Avg latency" value={formatDuration(metrics.averageDurationMs)} />
      <Metric label="Tokens" value={metrics.totalTokens.toLocaleString()} />
      <Metric label="Cost" value={formatCurrency(metrics.estimatedCostUsd)} />
      <Metric label="Top failing tool" value={metrics.mostCommonFailingTool ?? "None"} />
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="metric">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function RunsTable({ traces, onSelect }: { traces: TraceSummary[]; onSelect: (id: string) => void }) {
  if (traces.length === 0) {
    return (
      <section className="panel empty">
        <h2>No runs yet</h2>
        <p>Start the collector, run the basic agent example, then refresh this page.</p>
      </section>
    );
  }

  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>Recent runs</h2>
        <span>{traces.length} stored locally</span>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Run name</th>
              <th>Project</th>
              <th>Status</th>
              <th>Start time</th>
              <th>Duration</th>
              <th>Total tokens</th>
              <th>Estimated cost</th>
              <th>Errors</th>
            </tr>
          </thead>
          <tbody>
            {traces.map((trace) => (
              <tr key={trace.id} onClick={() => onSelect(trace.id)}>
                <td>
                  <button className="link-button">{trace.name}</button>
                </td>
                <td>{trace.project}</td>
                <td>
                  <StatusBadge status={trace.status} />
                </td>
                <td>{formatDate(trace.startedAt)}</td>
                <td>{formatDuration(trace.durationMs)}</td>
                <td>{trace.totalTokens.toLocaleString()}</td>
                <td>{formatCurrency(trace.estimatedCostUsd)}</td>
                <td>{trace.errorCount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function TraceDetail({
  trace,
  selectedItem,
  onSelectItem
}: {
  trace: TraceWithChildren;
  selectedItem: InspectorItem;
  onSelectItem: (item: InspectorItem) => void;
}) {
  const llmCalls = trace.spans.filter((span) => span.type === "llm");
  const toolCalls = trace.spans.filter((span) => span.type === "tool");
  const errors = trace.events.filter((event) => event.type === "error");
  const totalTokens = trace.spans.reduce((sum, span) => sum + (span.totalTokens ?? 0), 0);
  const costUsd = trace.spans.reduce((sum, span) => sum + (span.costUsd ?? 0), 0);

  return (
    <div className="detail-grid">
      <section className="panel detail-main">
        <div className="trace-title">
          <div>
            <h2>{trace.name}</h2>
            <p>{trace.project}</p>
          </div>
          <StatusBadge status={trace.status} />
        </div>

        <div className="summary-strip">
          <Metric label="Duration" value={formatDuration(trace.durationMs)} />
          <Metric label="Tokens" value={totalTokens.toLocaleString()} />
          <Metric label="Cost" value={formatCurrency(costUsd)} />
          <Metric label="Errors" value={errors.length.toString()} />
        </div>

        <Timeline spans={trace.spans} onSelect={(span) => onSelectItem({ kind: "span", data: span })} />
        <EventList events={trace.events} onSelect={(event) => onSelectItem({ kind: "event", data: event })} />
      </section>

      <aside className="side-stack">
        <CallList title="LLM calls" spans={llmCalls} onSelect={(span) => onSelectItem({ kind: "span", data: span })} />
        <CallList title="Tool calls" spans={toolCalls} onSelect={(span) => onSelectItem({ kind: "span", data: span })} />
        <ErrorList errors={errors} onSelect={(event) => onSelectItem({ kind: "event", data: event })} />
        <Inspector item={selectedItem} />
      </aside>
    </div>
  );
}

function Timeline({ spans, onSelect }: { spans: Span[]; onSelect: (span: Span) => void }) {
  const maxDuration = Math.max(...spans.map((span) => span.durationMs ?? 0), 1);

  return (
    <section className="section-block">
      <h3>Timeline</h3>
      <div className="timeline">
        {spans.map((span) => (
          <button key={span.id} className="timeline-row" onClick={() => onSelect(span)}>
            <span className="timeline-meta">
              <strong>{span.name}</strong>
              <small>
                {span.type} · {formatDuration(span.durationMs)}
              </small>
            </span>
            <span className="duration-track">
              <span style={{ width: `${Math.max(8, ((span.durationMs ?? 0) / maxDuration) * 100)}%` }} />
            </span>
            <StatusBadge status={span.status} />
          </button>
        ))}
      </div>
    </section>
  );
}

function EventList({ events, onSelect }: { events: TelemetryEvent[]; onSelect: (event: TelemetryEvent) => void }) {
  return (
    <section className="section-block">
      <h3>Events</h3>
      <div className="event-list">
        {events.map((event) => (
          <button key={event.id} className="event-row" onClick={() => onSelect(event)}>
            <span className={`level ${event.level}`}>{event.level}</span>
            <span>{event.type}</span>
            <strong>{event.message ?? "No message"}</strong>
            <time>{formatDate(event.timestamp)}</time>
          </button>
        ))}
      </div>
    </section>
  );
}

function CallList({ title, spans, onSelect }: { title: string; spans: Span[]; onSelect: (span: Span) => void }) {
  return (
    <section className="panel side-panel">
      <h3>{title}</h3>
      {spans.length === 0 ? <p className="muted">None recorded.</p> : null}
      {spans.map((span) => (
        <button key={span.id} className="compact-row" onClick={() => onSelect(span)}>
          <span>
            <strong>{span.name}</strong>
            <small>{formatDuration(span.durationMs)}</small>
          </span>
          <span>{span.totalTokens?.toLocaleString() ?? "0"} tokens</span>
        </button>
      ))}
    </section>
  );
}

function ErrorList({ errors, onSelect }: { errors: TelemetryEvent[]; onSelect: (event: TelemetryEvent) => void }) {
  return (
    <section className="panel side-panel">
      <h3>Errors</h3>
      {errors.length === 0 ? <p className="muted">No errors recorded.</p> : null}
      {errors.map((event) => (
        <button key={event.id} className="compact-row error-row" onClick={() => onSelect(event)}>
          <span>
            <strong>{event.message ?? "Error"}</strong>
            <small>{formatDate(event.timestamp)}</small>
          </span>
        </button>
      ))}
    </section>
  );
}

function Inspector({ item }: { item: InspectorItem }) {
  const title = item ? `${item.kind}: ${"name" in item.data ? item.data.name : item.data.type}` : "Inspector";

  return (
    <section className="panel side-panel inspector">
      <h3>{title}</h3>
      <pre>{item ? JSON.stringify(item.data, null, 2) : "Click a span or event to inspect raw JSON."}</pre>
    </section>
  );
}

function StatusBadge({ status }: { status: string }) {
  return <span className={`status ${status}`}>{status}</span>;
}

function getTraceIdFromHash(): string | null {
  const match = window.location.hash.match(/^#trace\/(.+)$/);
  return match?.[1] ?? null;
}

function formatDate(value?: string | null): string {
  if (!value) {
    return "Open";
  }

  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  }).format(new Date(value));
}

function formatDuration(value?: number | null): string {
  if (value == null) {
    return "Open";
  }

  if (value < 1000) {
    return `${Math.round(value)}ms`;
  }

  return `${(value / 1000).toFixed(2)}s`;
}

function formatCurrency(value?: number | null): string {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 4,
    maximumFractionDigits: 4
  }).format(value ?? 0);
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
