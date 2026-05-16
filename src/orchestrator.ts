// Entry point. One query() call sets up the whole team.
//
// What's happening here, conceptually:
//   1. We call query() with the Lead's system prompt and three subagent
//      definitions (frontend / backend / devops).
//   2. The SDK runs the Lead in an agent loop. Whenever the Lead emits an
//      `Agent` tool call referencing one of our subagent names, the SDK
//      spawns that subagent with its own context window and prompt.
//   3. Multiple `Agent` tool calls in a single assistant message run in
//      parallel — that's how we get "three specialists working at once".
//   4. The async iterable streams every message (assistant text, tool uses,
//      tool results, final result) — we just pretty-print them.

import { query } from "@anthropic-ai/claude-agent-sdk";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { prompts } from "./prompts.js";
import { logMessage } from "./logger.js";

const TASK_PATH = "tasks/url-shortener.md";
const OUTPUT_DIR = "output";

// Make sure the specialists have somewhere to write before they start.
for (const sub of ["frontend", "backend", "infra"]) {
  mkdirSync(resolve(OUTPUT_DIR, sub), { recursive: true });
}

const orchestratorPrompt = `Read the task specification at ${TASK_PATH}.

Plan and deliver this project by delegating to your specialist team. Each specialist writes their output under ${OUTPUT_DIR}/<their-domain>/.

Process:
1. Read the task spec, then write a plan + the LOCKED API contract to ${OUTPUT_DIR}/PLAN.md. Both specialists will read it as the source of truth.
2. Dispatch ALL THREE specialists IN PARALLEL by issuing three Agent tool calls in a single response. Each dispatch should reference ${OUTPUT_DIR}/PLAN.md and tell the specialist exactly what to build.
3. When they return, review for consistency — do the BE's endpoints match the FE's expectations? Does the DevOps stack reference the right Lambda handler?
4. If there is a clear integration gap, dispatch a focused revision round.
5. Write ${OUTPUT_DIR}/INTEGRATION.md summarising how to run the project locally and what the DevOps stack would deploy.

Use TodoWrite to track progress. Do not write FE/BE/DevOps code yourself — delegate.`;

async function main(): Promise<void> {
  console.log("═".repeat(60));
  console.log("  Multi-agent SWE PoC");
  console.log("═".repeat(60));
  console.log(`  Task:   ${TASK_PATH}`);
  console.log(`  Output: ${OUTPUT_DIR}/`);
  console.log(`  Lead:        claude-opus-4-7`);
  console.log(`  Specialists: claude-sonnet-4-6 (frontend, backend, devops)`);
  console.log("═".repeat(60));
  console.log("");

  const stream = query({
    prompt: orchestratorPrompt,
    options: {
      model: "claude-opus-4-7",
      systemPrompt: prompts.lead,
      cwd: process.cwd(),
      // bypassPermissions: skip per-tool approval prompts so the script runs
      // unattended. Trade-off: any tool listed in `allowedTools` can fire
      // without you confirming. Fine for a sandboxed PoC; for production
      // pipelines prefer permissionMode: "default" with a canUseTool callback.
      permissionMode: "bypassPermissions",
      // Note: "Agent" MUST be in this list for the Lead to invoke subagents.
      allowedTools: ["Read", "Write", "Edit", "TodoWrite", "Agent"],
      agents: {
        frontend: {
          description:
            "Frontend specialist. Builds React + TypeScript + Vite apps. " +
            "Writes only to output/frontend/. Use for UI, components, " +
            "client-side state, or browser code.",
          prompt: prompts.frontend,
          tools: ["Read", "Write", "Edit"],
          model: "sonnet",
        },
        backend: {
          description:
            "Backend specialist. Builds Node + Express + TypeScript APIs. " +
            "Writes only to output/backend/. Use for HTTP endpoints, " +
            "server-side logic, or data validation.",
          prompt: prompts.backend,
          tools: ["Read", "Write", "Edit"],
          model: "sonnet",
        },
        devops: {
          description:
            "AWS infrastructure specialist. Writes AWS CDK (TypeScript) " +
            "stacks to output/infra/. Has NO Bash tool — physically cannot " +
            "deploy. Use for IaC, deployment design, and architecture docs.",
          prompt: prompts.devops,
          tools: ["Read", "Write", "Edit"],
          model: "sonnet",
        },
      },
    },
  });

  for await (const message of stream) {
    logMessage(message);
  }
}

main().catch((err) => {
  console.error("\n[fatal] Orchestrator failed:", err);
  process.exit(1);
});
