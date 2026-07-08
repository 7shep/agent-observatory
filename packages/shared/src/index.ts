import { z } from "zod";

export const statuses = ["running", "success", "error", "cancelled", "timeout"] as const;
export const spanTypes = [
  "agent",
  "llm",
  "tool",
  "memory",
  "retrieval",
  "validation",
  "retry",
  "system"
] as const;
export const eventTypes = [
  "trace_started",
  "trace_finished",
  "span_started",
  "span_finished",
  "llm_call_started",
  "llm_call_finished",
  "tool_call_started",
  "tool_call_finished",
  "memory_lookup",
  "retry",
  "error",
  "log"
] as const;

export const statusSchema = z.enum(statuses);
export const spanTypeSchema = z.enum(spanTypes);
export const eventTypeSchema = z.enum(eventTypes);

const jsonObjectSchema = z.record(z.string(), z.unknown());
const nullableNumberSchema = z.number().finite().nonnegative().nullable().optional();
const timestampSchema = z.string().datetime();

export const traceSchema = z.object({
  id: z.string().min(1),
  project: z.string().min(1),
  name: z.string().min(1),
  status: statusSchema,
  startedAt: timestampSchema,
  endedAt: timestampSchema.nullable().optional(),
  durationMs: nullableNumberSchema,
  metadata: jsonObjectSchema.default({}),
  createdAt: timestampSchema.optional()
});

export const spanSchema = z.object({
  id: z.string().min(1),
  traceId: z.string().min(1),
  parentSpanId: z.string().min(1).nullable().optional(),
  name: z.string().min(1),
  type: spanTypeSchema,
  status: statusSchema,
  startedAt: timestampSchema,
  endedAt: timestampSchema.nullable().optional(),
  durationMs: nullableNumberSchema,
  inputTokens: nullableNumberSchema,
  outputTokens: nullableNumberSchema,
  totalTokens: nullableNumberSchema,
  costUsd: nullableNumberSchema,
  metadata: jsonObjectSchema.default({}),
  createdAt: timestampSchema.optional()
});

export const eventLevelSchema = z.enum(["debug", "info", "warn", "error"]);

export const eventSchema = z.object({
  id: z.string().min(1),
  traceId: z.string().min(1),
  spanId: z.string().min(1).nullable().optional(),
  type: eventTypeSchema,
  level: eventLevelSchema.default("info"),
  message: z.string().optional(),
  payload: jsonObjectSchema.default({}),
  timestamp: timestampSchema,
  createdAt: timestampSchema.optional()
});

export const traceWithChildrenSchema = traceSchema.extend({
  spans: z.array(spanSchema),
  events: z.array(eventSchema)
});

export type Status = z.infer<typeof statusSchema>;
export type SpanType = z.infer<typeof spanTypeSchema>;
export type EventType = z.infer<typeof eventTypeSchema>;
export type EventLevel = z.infer<typeof eventLevelSchema>;
export type Trace = z.infer<typeof traceSchema>;
export type Span = z.infer<typeof spanSchema>;
export type TelemetryEvent = z.infer<typeof eventSchema>;
export type TraceWithChildren = z.infer<typeof traceWithChildrenSchema>;

export type TraceSummary = Trace & {
  totalTokens: number;
  estimatedCostUsd: number;
  errorCount: number;
  spanCount: number;
};

export type MetricsSummary = {
  totalRuns: number;
  successRate: number;
  averageDurationMs: number;
  totalTokens: number;
  estimatedCostUsd: number;
  errorCount: number;
  mostCommonFailingTool: string | null;
};
