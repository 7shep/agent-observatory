import { Observatory } from "@observatory/sdk";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const obs = new Observatory({
  project: "demo-agent",
  endpoint: process.env.OBSERVATORY_ENDPOINT ?? "http://localhost:4319"
});

async function runDemo({ failTool }: { failTool: boolean }) {
  const trace = await obs.startTrace({
    name: failTool ? "demo-run-with-error" : "demo-run-success",
    metadata: {
      scenario: failTool ? "tool failure" : "happy path",
      input: "Summarize open incidents and pick the next action"
    }
  });

  const agentSpan = await trace.startSpan({
    name: "agent orchestration",
    type: "agent",
    metadata: {
      agent: "basic-agent",
      version: "0.1.0"
    }
  });

  await trace.logEvent({
    type: "log",
    message: "Agent received task",
    payload: {
      task: "Summarize open incidents and pick the next action"
    }
  });

  const llmSpan = await trace.startSpan({
    name: "planner",
    type: "llm",
    parentSpanId: agentSpan.id,
    metadata: {
      provider: "simulated",
      model: "gpt-5",
      promptPreview: "Create a short plan for incident triage."
    }
  });
  await sleep(450);
  await llmSpan.end({
    status: "success",
    inputTokens: 500,
    outputTokens: 120,
    costUsd: 0.01,
    metadata: {
      outputPreview: "Check severity, inspect recent deploys, query incident status."
    }
  });

  const toolSpan = await trace.startSpan({
    name: "query_incident_status",
    type: "tool",
    parentSpanId: agentSpan.id,
    metadata: {
      tool: "query_incident_status",
      args: { service: "checkout" }
    }
  });
  await sleep(300);

  if (failTool) {
    const error = new Error("Incident status service timed out");
    await toolSpan.captureError(error);
    await toolSpan.end({
      status: "error",
      metadata: {
        resultPreview: "No result returned before timeout."
      }
    });
    await agentSpan.end({ status: "error" });
    await trace.end({ status: "error" });
    return;
  }

  await toolSpan.end({
    status: "success",
    metadata: {
      resultPreview: "checkout incident is mitigated, latency back to baseline"
    }
  });

  await agentSpan.end({ status: "success" });
  await trace.end({ status: "success" });
}

await runDemo({ failTool: false });
await runDemo({ failTool: true });

console.log("Emitted two demo Observatory traces. Open the dashboard to inspect them.");
