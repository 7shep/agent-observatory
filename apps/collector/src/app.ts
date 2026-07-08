import cors from "@fastify/cors";
import Fastify from "fastify";
import { eventSchema, spanSchema, traceSchema } from "@observatory/shared";
import { ZodError } from "zod";
import { createDatabase, type ObservatoryDatabase } from "./db.js";

export type CreateAppOptions = {
  db?: ObservatoryDatabase;
};

export async function createApp(options: CreateAppOptions = {}) {
  const db = options.db ?? createDatabase();
  const app = Fastify({
    logger: process.env.NODE_ENV === "test" ? false : { level: process.env.LOG_LEVEL ?? "info" }
  });

  await app.register(cors, {
    origin: true
  });

  app.get("/health", async () => ({ ok: true }));

  app.post("/api/traces", async (request, reply) => {
    const trace = traceSchema.parse(request.body);
    const saved = db.upsertTrace(trace);
    return reply.code(201).send(saved);
  });

  app.post("/api/spans", async (request, reply) => {
    const span = spanSchema.parse(request.body);
    const saved = db.upsertSpan(span);
    return reply.code(201).send(saved);
  });

  app.post("/api/events", async (request, reply) => {
    const event = eventSchema.parse(request.body);
    const saved = db.insertEvent(event);
    return reply.code(201).send(saved);
  });

  app.get("/api/traces", async () => db.listTraces());

  app.get<{ Params: { id: string } }>("/api/traces/:id", async (request, reply) => {
    const trace = db.getTrace(request.params.id);
    if (!trace) {
      return reply.code(404).send({ error: "Trace not found" });
    }

    return trace;
  });

  app.get("/api/metrics/summary", async () => db.getMetricsSummary());

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ZodError) {
      return reply.code(400).send({
        error: "Invalid telemetry payload",
        details: error.issues
      });
    }

    app.log.error(error);
    return reply.code(500).send({ error: "Internal collector error" });
  });

  app.addHook("onClose", async () => {
    if (!options.db) {
      db.close();
    }
  });

  return app;
}
