import type {
  EventLevel,
  EventType,
  Span,
  SpanType,
  Status,
  TelemetryEvent,
  Trace
} from "@observatory/shared";

type FetchLike = (url: string | URL | Request, init?: RequestInit) => Promise<Response>;

export type ObservatoryOptions = {
  project: string;
  endpoint?: string;
  fetch?: FetchLike;
};

export type StartTraceInput = {
  name: string;
  metadata?: Record<string, unknown>;
};

export type StartSpanInput = {
  name: string;
  type: SpanType;
  parentSpanId?: string | null;
  metadata?: Record<string, unknown>;
};

export type EndSpanInput = {
  status?: Exclude<Status, "running">;
  metadata?: Record<string, unknown>;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  costUsd?: number;
};

export type EndTraceInput = {
  status?: Exclude<Status, "running">;
  metadata?: Record<string, unknown>;
};

export type LogEventInput = {
  type: EventType;
  level?: EventLevel;
  message?: string;
  spanId?: string | null;
  payload?: Record<string, unknown>;
};

const defaultEndpoint = "http://localhost:4319";

export class Observatory {
  private readonly endpoint: string;
  private readonly fetchImpl: FetchLike;
  readonly project: string;

  constructor(options: ObservatoryOptions) {
    this.project = options.project;
    this.endpoint = (options.endpoint ?? defaultEndpoint).replace(/\/$/, "");
    this.fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);
  }

  async startTrace(input: StartTraceInput): Promise<TraceHandle> {
    const now = new Date();
    const trace: Trace = {
      id: createId("trace"),
      project: this.project,
      name: input.name,
      status: "running",
      startedAt: now.toISOString(),
      metadata: input.metadata ?? {}
    };

    const handle = new TraceHandle(this, trace, now.getTime());
    await this.send("/api/traces", trace);
    await handle.logEvent({
      type: "trace_started",
      message: `Trace started: ${trace.name}`,
      payload: { project: trace.project }
    });

    return handle;
  }

  async send(path: string, payload: unknown): Promise<void> {
    const response = await this.fetchImpl(`${this.endpoint}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Observatory collector request failed: ${response.status} ${text}`);
    }
  }
}

export class TraceHandle {
  readonly id: string;
  private readonly spans = new Map<string, SpanHandle>();

  constructor(
    private readonly client: Observatory,
    private trace: Trace,
    private readonly startedAtMs: number
  ) {
    this.id = trace.id;
  }

  async startSpan(input: StartSpanInput): Promise<SpanHandle> {
    const now = new Date();
    const span: Span = {
      id: createId("span"),
      traceId: this.trace.id,
      parentSpanId: input.parentSpanId ?? null,
      name: input.name,
      type: input.type,
      status: "running",
      startedAt: now.toISOString(),
      metadata: input.metadata ?? {}
    };

    const handle = new SpanHandle(this.client, span, now.getTime());
    this.spans.set(span.id, handle);
    await this.client.send("/api/spans", span);
    return handle;
  }

  async logEvent(input: LogEventInput): Promise<TelemetryEvent> {
    const event: TelemetryEvent = {
      id: createId("event"),
      traceId: this.trace.id,
      spanId: input.spanId ?? null,
      type: input.type,
      level: input.level ?? (input.type === "error" ? "error" : "info"),
      message: input.message,
      payload: input.payload ?? {},
      timestamp: new Date().toISOString()
    };

    await this.client.send("/api/events", event);
    return event;
  }

  async captureError(error: unknown, input: Omit<LogEventInput, "type" | "level" | "payload"> = {}) {
    return this.logEvent({
      ...input,
      type: "error",
      level: "error",
      message: input.message ?? toErrorMessage(error),
      payload: serializeError(error)
    });
  }

  async end(input: EndTraceInput = {}): Promise<Trace> {
    const endedAt = new Date();
    this.trace = {
      ...this.trace,
      status: input.status ?? "success",
      endedAt: endedAt.toISOString(),
      durationMs: Math.max(0, endedAt.getTime() - this.startedAtMs),
      metadata: { ...this.trace.metadata, ...(input.metadata ?? {}) }
    };

    await this.client.send("/api/traces", this.trace);
    await this.logEvent({
      type: "trace_finished",
      message: `Trace finished: ${this.trace.name}`,
      payload: { status: this.trace.status, durationMs: this.trace.durationMs }
    });

    return this.trace;
  }
}

export class SpanHandle {
  readonly id: string;

  constructor(
    private readonly client: Observatory,
    private span: Span,
    private readonly startedAtMs: number
  ) {
    this.id = span.id;
  }

  async logEvent(input: Omit<LogEventInput, "spanId">): Promise<TelemetryEvent> {
    const event: TelemetryEvent = {
      id: createId("event"),
      traceId: this.span.traceId,
      spanId: this.span.id,
      type: input.type,
      level: input.level ?? (input.type === "error" ? "error" : "info"),
      message: input.message,
      payload: input.payload ?? {},
      timestamp: new Date().toISOString()
    };

    await this.client.send("/api/events", event);
    return event;
  }

  async captureError(error: unknown, input: Omit<LogEventInput, "type" | "level" | "payload" | "spanId"> = {}) {
    return this.logEvent({
      ...input,
      type: "error",
      level: "error",
      message: input.message ?? toErrorMessage(error),
      payload: serializeError(error)
    });
  }

  async end(input: EndSpanInput = {}): Promise<Span> {
    const endedAt = new Date();
    const inputTokens = input.inputTokens ?? this.span.inputTokens;
    const outputTokens = input.outputTokens ?? this.span.outputTokens;
    const totalTokens = input.totalTokens ?? sumTokens(inputTokens, outputTokens);

    this.span = {
      ...this.span,
      status: input.status ?? "success",
      endedAt: endedAt.toISOString(),
      durationMs: Math.max(0, endedAt.getTime() - this.startedAtMs),
      inputTokens,
      outputTokens,
      totalTokens,
      costUsd: input.costUsd ?? this.span.costUsd,
      metadata: { ...this.span.metadata, ...(input.metadata ?? {}) }
    };

    await this.client.send("/api/spans", this.span);
    await this.logEvent({
      type: eventTypeForFinishedSpan(this.span.type),
      message: `Span finished: ${this.span.name}`,
      payload: {
        status: this.span.status,
        durationMs: this.span.durationMs,
        inputTokens: this.span.inputTokens,
        outputTokens: this.span.outputTokens,
        totalTokens: this.span.totalTokens,
        costUsd: this.span.costUsd
      }
    });

    return this.span;
  }
}

function createId(prefix: string): string {
  const uuid =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}_${Math.random().toString(16).slice(2)}`;
  return `${prefix}_${uuid}`;
}

function sumTokens(inputTokens?: number | null, outputTokens?: number | null): number | undefined {
  if (typeof inputTokens !== "number" && typeof outputTokens !== "number") {
    return undefined;
  }

  return (inputTokens ?? 0) + (outputTokens ?? 0);
}

function eventTypeForFinishedSpan(type: SpanType): EventType {
  if (type === "llm") {
    return "llm_call_finished";
  }

  if (type === "tool") {
    return "tool_call_finished";
  }

  return "span_finished";
}

function toErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return String(error);
}

function serializeError(error: unknown): Record<string, unknown> {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack
    };
  }

  return { message: String(error) };
}
