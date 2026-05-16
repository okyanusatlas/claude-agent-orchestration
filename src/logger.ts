// Pretty-prints SDK messages so you can SEE the orchestration happen.
// Lead = magenta, frontend = cyan, backend = yellow, devops = green.

import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";

const C = {
  reset: "\x1b[0m",
  dim: "\x1b[2m",
  bold: "\x1b[1m",
  lead: "\x1b[35m",      // magenta
  frontend: "\x1b[36m",  // cyan
  backend: "\x1b[33m",   // yellow
  devops: "\x1b[32m",    // green
  tool: "\x1b[34m",      // blue
  ok: "\x1b[1m\x1b[32m",
  err: "\x1b[1m\x1b[31m",
} as const;

type AgentName = "lead" | "frontend" | "backend" | "devops";

// Map each Agent tool_use_id back to which specialist it spawned, so when
// the subagent's own assistant messages arrive (carrying parent_tool_use_id),
// we can colour-code them correctly.
const SPECIALIST_BY_TOOL_ID = new Map<string, AgentName>();

function tagFor(msg: any): { name: AgentName; color: string } {
  if (!msg.parent_tool_use_id) return { name: "lead", color: C.lead };
  const name = SPECIALIST_BY_TOOL_ID.get(msg.parent_tool_use_id);
  if (name) return { name, color: C[name] };
  return { name: "lead", color: C.tool };
}

function truncate(s: string, n: number): string {
  if (!s) return "";
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}

function summariseInput(name: string, input: any): string {
  if (!input) return "";
  if (name === "Write" || name === "Edit") return `→ ${input.file_path ?? ""}`;
  if (name === "Read") return `← ${input.file_path ?? ""}`;
  if (name === "TodoWrite") return `(${(input.todos ?? []).length} items)`;
  if (name === "Bash") return truncate(input.command ?? "", 80);
  return truncate(JSON.stringify(input), 80);
}

export function logMessage(msg: SDKMessage): void {
  const m = msg as any;

  if (m.type === "system" && m.subtype === "init") {
    const tools = (m.tools ?? []).join(", ");
    const agents = Object.keys(m.agents ?? {}).join(", ");
    console.log(`${C.dim}[init] tools:     ${tools}${C.reset}`);
    if (agents) console.log(`${C.dim}[init] subagents: ${agents}${C.reset}`);
    console.log("");
    return;
  }

  if (m.type === "assistant") {
    const { name, color } = tagFor(m);
    const indent = name === "lead" ? "" : "    ";

    for (const block of m.message?.content ?? []) {
      if (block.type === "text" && block.text?.trim()) {
        for (const line of block.text.trim().split("\n")) {
          console.log(`${color}[${name}]${C.reset} ${indent}${line}`);
        }
      } else if (block.type === "tool_use") {
        if (block.name === "Agent" || block.name === "Task") {
          const subtype = block.input?.subagent_type as AgentName | undefined;
          if (subtype && block.id) SPECIALIST_BY_TOOL_ID.set(block.id, subtype);
          const subColor = subtype ? C[subtype] : C.tool;
          console.log("");
          console.log(`${subColor}${C.bold}─── lead dispatches → @${subtype} ───${C.reset}`);
          console.log(`${C.dim}${truncate(block.input?.prompt ?? "", 240)}${C.reset}`);
          console.log("");
        } else {
          console.log(
            `${C.tool}${indent}[${name} · ${block.name}]${C.reset} ` +
            `${C.dim}${summariseInput(block.name, block.input)}${C.reset}`,
          );
        }
      }
    }
    return;
  }

  if (m.type === "result") {
    console.log("");
    console.log(`${C.ok}${"═".repeat(60)}${C.reset}`);
    console.log(`${C.ok}  ORCHESTRATION COMPLETE  (${m.subtype})${C.reset}`);
    if (m.usage) {
      console.log(
        `${C.dim}  tokens: in=${m.usage.input_tokens} ` +
        `out=${m.usage.output_tokens}${C.reset}`,
      );
    }
    if (typeof m.total_cost_usd === "number") {
      console.log(`${C.dim}  cost:   $${m.total_cost_usd.toFixed(4)}${C.reset}`);
    }
    console.log(`${C.ok}${"═".repeat(60)}${C.reset}`);
    return;
  }

  if (m.type === "permission_denied") {
    console.log(`${C.err}[permission denied] ${m.tool_name ?? "?"}${C.reset}`);
    return;
  }
}
