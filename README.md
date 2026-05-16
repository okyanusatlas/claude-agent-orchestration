# Multi-agent SWE PoC

A working demonstration of how to orchestrate **a team of Claude agents** to deliver a software project. One **Lead** decomposes the work, three **specialists** (Frontend, Backend, DevOps) execute in parallel — each with their own context window, system prompt, and a deliberately restricted toolset.

This is the engineering pattern behind contract roles like "supervise a team of agents writing code" — a human directs the orchestration, the agents do the typing.

---

## Table of contents

1. [What this is](#1-what-this-is)
2. [The team](#2-the-team)
3. [What's in this repo (the scaffolding) and why](#3-whats-in-this-repo-the-scaffolding-and-why)
4. [Prerequisites](#4-prerequisites)
5. [How to run the orchestration](#5-how-to-run-the-orchestration)
6. [What happens when you type `go`](#6-what-happens-when-you-type-go)
7. [Expected outputs](#7-expected-outputs)
8. [How it actually works under the hood](#8-how-it-actually-works-under-the-hood)
9. [Production gaps (what this PoC deliberately doesn't do)](#9-production-gaps)
10. [Running the *generated* app locally (the URL shortener)](#10-running-the-generated-app-locally-the-url-shortener)
11. [Alternative: the SDK path (for unattended/programmatic runs)](#11-alternative-the-sdk-path)
12. [Adapting and extending](#12-adapting-and-extending)
13. [Verified against](#13-verified-against)

---

## 1. What this is

A self-contained demo that takes a one-page feature spec (`tasks/url-shortener.md`) and turns it into a complete, runnable full-stack project — **without you writing a line of application code**. You describe the goal once; a Lead Engineer agent decomposes it; three specialist agents build the pieces in parallel; the Lead reviews and integrates the result.

The deliverable for the demo task is a working URL shortener:

- React + TypeScript + Vite frontend
- Node + Express + TypeScript backend (with both a local server entry and an AWS Lambda handler entry)
- AWS CDK (TypeScript) infrastructure stack provisioning Lambda + DynamoDB + API Gateway + S3 + CloudFront

You can swap the task at any time — just edit `tasks/url-shortener.md`, run `go` again, and the same team will build whatever you spec.

### Why anyone should care

Contracts like "fully remote, Node/TS/AWS, supervise a team of agents" are a real category of work in 2026. The skill isn't writing the code — the agents do that. The skill is **decomposing a problem cleanly, designing the API contract before anyone codes, defining the right tool boundaries for each specialist, and reviewing the integration**. This repo is the smallest realistic example of that skill exercised end-to-end.

---

## 2. The team

| Agent | Role | Tools allowed | Model | Output |
|---|---|---|---|---|
| **Lead** | Decompose, lock the contract, dispatch, review, integrate | Read, Write, Edit, Task (subagent invocation), TodoWrite, Glob, Grep | Whatever model your Claude Code session is running (Opus recommended) | `output/PLAN.md`, `output/INTEGRATION.md`, `output/LOG.md` summary section |
| **@frontend** | React + TS + Vite SPA | Read, Write, Edit | Sonnet | `output/frontend/` |
| **@backend** | Node + Express + TS API + Lambda handler | Read, Write, Edit | Sonnet | `output/backend/` |
| **@devops** | AWS CDK (TypeScript) stack | Read, Write, Edit (**no Bash** — cannot deploy) | Sonnet | `output/infra/` |

The Lead is **you** — well, the interactive Claude Code session running in this directory. There is no separate "Lead" file or agent definition; the Lead's playbook is `CLAUDE.md`, which Claude Code auto-loads when you start a session here.

The three specialists are defined in `.claude/agents/*.md` — Markdown files with YAML frontmatter that Claude Code reads at startup to register them as available `subagent_type`s.

---

## 3. What's in this repo (the scaffolding) and why

Everything in this repo is **scaffolding** — files written by hand to define how the team operates. The actual application code is *generated at runtime* by the team into `output/`.

```
multi-agent-swe-poc/
│
├── CLAUDE.md                          ← The Lead's playbook. Auto-loaded by
│                                        Claude Code when you open a session
│                                        in this directory. Tells the Lead
│                                        how to operate and who its team is.
│
├── README.md                          ← This file.
│
├── tasks/
│   └── url-shortener.md               ← The spec the Lead reads when you
│                                        type "go". Swap this to change what
│                                        the team builds.
│
├── .claude/
│   ├── settings.json                  ← Project-scoped permissions
│   │                                    (which tools are auto-allowed) and
│   │                                    the PostToolUse hook registration.
│   │
│   ├── agents/                        ← One Markdown file per specialist.
│   │   ├── frontend.md                  Frontmatter: name, description,
│   │   ├── backend.md                   tools allowlist, model. Body: the
│   │   └── devops.md                    full system prompt.
│   │
│   └── hooks/
│       └── log-tool-use.sh            ← Bash script. PostToolUse hook fires
│                                        it for every tool call across the
│                                        whole orchestration. The script
│                                        appends a human-readable line to
│                                        output/LOG.md.
│
├── .env.example                       ← Only relevant for Option 2 (SDK path).
│                                        Has the placeholder for an API key.
│
├── .gitignore
│
└── output/                            ← Empty in a fresh clone. Populated
                                         entirely at runtime by the team
                                         when you type "go".
```

### Why each piece exists

**`CLAUDE.md` — Lead's playbook.** Claude Code auto-loads any `CLAUDE.md` it finds when starting a session in a directory. The model treats it as part of the system prompt. Putting the Lead's role, team description, and operating procedure here means you don't have to retype it every session — just `cd` in, run `claude`, type `go`, and the model already knows what to do.

**`.claude/agents/<name>.md` — specialist definitions.** Each file is a *registered subagent* the Lead can invoke via the `Task` tool with `subagent_type: "frontend"` (or `backend`, `devops`). The YAML frontmatter (`name`, `description`, `tools`, `model`) tells Claude Code how to register the subagent. The Markdown body is the specialist's *system prompt* — only loaded into context when the subagent is actually invoked. That's how a project with 50 subagents doesn't bloat your context window.

The `tools: Read, Write, Edit` line is an **allowlist**, not a hint. The DevOps agent has no `Bash` in its tools — so the model physically cannot call a shell tool, which means it cannot `cdk deploy` even if it wanted to. That's how you build "an agent that writes infrastructure but cannot run it".

**`.claude/settings.json` — permissions + hook.** Two jobs:

1. `permissions.allow` lists the tools that should fire without prompting you ("Are you sure?") every time. Without this, Claude Code asks for approval on every Read/Write — fine when you're chatting, painful for an unattended orchestration.
2. `hooks.PostToolUse` registers `log-tool-use.sh` to run after every tool call. Matcher `"*"` means "all tools".

**`.claude/hooks/log-tool-use.sh` — the logger.** A bash script. When fired by Claude Code, it receives a JSON payload on stdin (with `tool_name`, `tool_input`, `tool_response`, etc.), formats a single human-readable line, and appends it to `output/LOG.md`. Notably, this hook fires for tool calls made *inside* each subagent's sub-session, not just the Lead's — which is what gives the log per-specialist granularity.

The script attributes each call to an agent heuristically: if the file path being written is under `output/frontend/`, it's tagged `@frontend`; under `output/backend/`, `@backend`; etc. The actual subagent identity isn't passed in the hook payload (undocumented in Claude Code), so this path heuristic is the practical workaround.

**`tasks/url-shortener.md` — the spec.** What the team is being asked to build. Functional requirements, suggested API contract, deployment shape. The Lead reads this and refines it into the locked `output/PLAN.md` before dispatching the specialists.

**`output/`** — empty in a fresh clone (it's `.gitignore`d). All 27 application files plus the four orchestration artefacts (PLAN.md, LOG.md, INTEGRATION.md, and three `<agent>.summary.md` files) are written by the team during a run.

---

## 4. Prerequisites

- **macOS or Linux.** The hook is a bash script; on Windows you'd run it through WSL.
- **Claude Code 2.x.** Install via `npm install -g @anthropic-ai/claude-code` if you don't have it. Check with `claude --version`.
- **A Claude subscription (Pro or Max).** The whole orchestration runs against your subscription limit, no API key needed. If you only have an API key (no subscription), use [Option 2 (SDK path)](#11-alternative-the-sdk-path) instead.
- **`jq`.** Used by the logging hook. Install with `brew install jq` (macOS) or `apt install jq` (Linux). Check with `jq --version`. The hook degrades gracefully if `jq` is missing (it'll write a "jq not found" line and skip the payload), but you want it installed for a clean log.
- **Node 20+.** Only required if you want to run the generated app afterwards (Vite needs Node 18+, the backend uses modern APIs).

---

## 5. How to run the orchestration

### From a fresh clone

```bash
# 1. Clone
git clone https://github.com/okyanusatlas/claude-agent-orchestration.git
cd claude-agent-orchestration

# 2. Make the logging hook executable (gets lost on some platforms during clone)
chmod +x .claude/hooks/log-tool-use.sh

# 3. Open a Claude Code session in this directory
claude
```

That's all the prep. No `npm install`, no `.env` setup. Inside the Claude Code session that opens, type:

```
go
```

…and press enter. (You can also type "deliver the URL shortener", "begin", "build it" — anything signalling start. The Lead picks up `CLAUDE.md` as its playbook automatically when the session opens here.)

### Permissions on the first run

Claude Code will prompt you to approve the first Read / Write / Task / hook invocation. Pick **"Yes, and don't ask again for this project"** each time. After the first run, the session runs unattended.

The pre-allowed tools (`Read`, `Write`, `Edit`, `TodoWrite`, `Task`, `Glob`, `Grep`) are listed in `.claude/settings.json` — feel free to tighten or loosen.

---

## 6. What happens when you type `go`

The whole run takes **roughly 8 minutes** on a Sonnet-backed specialist tier. Here's what happens phase by phase, drawn from a real run (timestamps included).

### Phase 0 — Session bootstrap (before you typed anything)

When you ran `claude`, Claude Code loaded into its system context:

- `~/.claude/CLAUDE.md` if you have one (your global preferences)
- `./CLAUDE.md` (this project's Lead playbook)
- `./.claude/settings.json` (permissions + hook config)
- The YAML frontmatter of every `.claude/agents/*.md` (registering `frontend`, `backend`, `devops` as available subagent_types — bodies are still on disk, not in context yet)

This is invisible — there are no log entries for it because nothing has been *invoked* yet.

### Phase 1 — Orientation (~35 seconds)

```
08:10:26  lead  Read   tasks/url-shortener.md
08:10:26  lead  Bash   ls -la /Users/.../multi-agent-swe-poc/
08:10:37  lead  Bash   ls .claude/agents/
08:11:00  lead  Read   .claude/agents/backend.md
08:11:01  lead  Read   .claude/agents/frontend.md
08:11:01  lead  Read   .claude/agents/devops.md
```

The Lead reads the task spec and inspects each specialist's full system prompt (it only had their `description` field in context up to this point — reading the bodies gives it the detail it needs to brief them precisely).

### Phase 2 — Lock the API contract (~73 seconds of "silent" thinking, then one Write)

```
08:12:14  lead  Write  output/PLAN.md
```

The Lead pauses ~73 seconds — that's it *composing* PLAN.md before writing. The result is a 181-line locked contract: three endpoints with full request/response/status shapes, a "shared decisions" table (ports 3001/5173, env var names, short-code regex, localStorage key, CORS policy), and six explicit "integration contract" points it will verify during review.

**This is the most important step.** All coordination cost between the three specialists gets paid here, once, up front. They won't talk to each other — they'll each just read this file.

### Phase 3 — Parallel dispatch (~91 seconds of concurrent specialist work)

The Lead emits three `Task` tool calls in a single assistant turn — one for each specialist. Each spawns a fresh sub-conversation. The log shows the three specialists *interleaving writes in real time*:

```
08:12:39  frontend  Write  output/frontend/package.json     ← @frontend starts
08:12:51  backend   Write  output/backend/package.json      ← @backend starts (overlap!)
08:12:55  frontend  Write  output/frontend/src/main.tsx     ← both writing same second
08:12:55  backend   Write  output/backend/tsconfig.json
08:13:03  devops    Write  output/infra/package.json        ← @devops starts
08:13:06  frontend  Write  output/frontend/src/api.ts
08:13:11  devops    Write  output/infra/cdk.json
08:13:13  frontend  Write  output/frontend/src/useRecents.ts
08:13:14  devops    Write  output/infra/tsconfig.json
...
```

Three completely separate model calls — separate context windows, separate system prompts — writing into three separate directories at the same wall-clock moment. Each specialist:

- Sees only its own system prompt (from `.claude/agents/<name>.md`) and the Lead's brief
- Reads `output/PLAN.md` as its source of truth
- Writes its files into its scoped output directory
- Cannot see the other specialists' work

### Phase 4 — Specialist summaries (~50s)

```
08:14:18  lead  Write  output/frontend.summary.md
08:14:31  lead  Write  output/backend.summary.md
08:14:55  devops  Write  output/infra/DEPLOYMENT.md
08:15:10  lead  Write  output/devops.summary.md
```

Each specialist closes out by reporting what they built. (Their system prompts also instruct them to write a `<name>.summary.md` themselves; in practice the Lead often does it on their behalf during the review.)

### Phase 5 — Integration review (~106s)

```
08:15:47  lead  TaskCreate (×3)              ← build a TODO of verification checks
08:16:08  frontend  Read  output/frontend/src/api.ts
08:16:08  backend   Read  output/backend/src/app.ts
08:16:09  backend   Read  output/backend/src/routes/shorten.ts
08:16:10  backend   Read  output/backend/src/lambda.ts
... [Lead spot-checks every claim it made in PLAN.md]
```

This is the part that makes the orchestration **trustworthy**. The Lead doesn't just rubber-stamp; it re-reads the specialists' code and verifies each of the six integration contract points with file:line precision. From a real run:

> **All five locked integration points hold:**
> 1. FE `api.ts:61,75` calls exactly `/api/shorten` and `/api/links/:code` against `VITE_API_BASE_URL`.
> 2. BE `app.ts:35-39` mounts `/api/*` before catch-all `/`; CORS permits `http://localhost:5173`.
> 3. BE `lambda.ts:14` exports `handler = serverless(app)`; tsconfig outputs to `dist/`.
> 4. DevOps `url-shortener-stack.ts:43-44` references `../backend/dist` + `lambda.handler`.
> 5. Short-code regex `^[a-zA-Z0-9]{7}$` identical in `links.ts:6` and `redirect.ts:6`.
>
> No revision round needed.

If any check failed, the Lead would have dispatched a focused revision round — a single `Task` call to the relevant agent with a precise correction request, not a full redo.

### Phase 6 — Final deliverable (~85s)

```
08:17:48  lead  Bash   cat >> output/LOG.md ...    ← append Specialist Summaries section
08:18:42  lead  Write  output/INTEGRATION.md
```

The Lead consolidates the three specialist summaries into `output/LOG.md` and writes the final `output/INTEGRATION.md` — a 180-line "how to run this locally and what would deploy if we ran cdk deploy" guide for the human reader.

---

## 7. Expected outputs

After a successful run, `output/` contains:

```
output/
├── PLAN.md                        # ~180 lines. The locked contract. Read this first.
├── INTEGRATION.md                 # ~180 lines. How to run the generated app + deploy diagram.
├── LOG.md                         # Auto-generated chronological tool log + summaries.
├── frontend.summary.md            # @frontend's milestone note (files created, decisions).
├── backend.summary.md             # @backend's milestone note (endpoints implemented).
├── devops.summary.md              # @devops's milestone note (AWS resources defined).
│
├── frontend/                      # 9 files. React + TypeScript + Vite SPA.
│   ├── package.json
│   ├── vite.config.ts
│   ├── tsconfig.json
│   ├── index.html
│   ├── README.md
│   └── src/
│       ├── main.tsx               # Vite entry
│       ├── App.tsx                # Root component, form + recents list
│       ├── api.ts                 # Typed client matching PLAN.md exactly
│       └── useRecents.ts          # localStorage hook
│
├── backend/                       # 12 files. Node + Express + TypeScript.
│   ├── package.json
│   ├── tsconfig.json
│   ├── README.md
│   ├── CONTRACT.md                # @backend's per-endpoint confirmation
│   └── src/
│       ├── server.ts              # Local dev entry (PORT=3001)
│       ├── app.ts                 # Configured Express app (shared)
│       ├── lambda.ts              # AWS Lambda entry (wraps app via serverless-http)
│       ├── store.ts               # In-memory Map<code, {originalUrl, createdAt}>
│       ├── code.ts                # crypto-random 7-char code generator
│       └── routes/
│           ├── shorten.ts         # POST /api/shorten
│           ├── links.ts           # GET /api/links/:code
│           └── redirect.ts        # GET /:code → 302
│
└── infra/                         # 6 files. AWS CDK (TypeScript) stack.
    ├── package.json
    ├── cdk.json
    ├── tsconfig.json
    ├── DEPLOYMENT.md              # Architecture diagram + deploy instructions
    ├── bin/app.ts                 # CDK app entry
    └── lib/url-shortener-stack.ts # Lambda + DynamoDB + API Gateway + S3 + CloudFront
```

### What each file is for, in one line

- **`PLAN.md`** — the contract every specialist agreed to. If you change this, the next run will obey the changes.
- **`INTEGRATION.md`** — the human-readable handover doc. Treat it like a tech lead's summary to their team.
- **`LOG.md`** — the raw timeline. Useful for understanding *what the team did and in what order*; less useful as user-facing docs.
- **`<agent>.summary.md`** — each specialist's "I did X, noted Y" milestone. Combined into `LOG.md` at the end.
- **`frontend/`, `backend/`, `infra/`** — the actual deliverables. Real, runnable code.

---

## 8. How it actually works under the hood

Five mechanics make this work:

### 8.1 Subagents are *scoped sub-conversations*

When the Lead invokes `@frontend`, Claude Code starts a **new conversation thread**. That thread has:

- System prompt = the body of `.claude/agents/frontend.md`
- First user message = whatever string the Lead passed in the `Task` tool's `prompt` argument
- Its own agentic loop (Read / Write / Edit until it produces a final assistant message)
- Its own context window — completely separate from the Lead's transcript

The Frontend agent's final assistant text comes back to the Lead as a single `tool_result`. The Frontend agent **never sees** the Backend agent's code or transcript. They share only what the Lead chooses to forward — typically just `PLAN.md`.

This is the central trick that makes multi-agent setups scale: bounded context per role. Adding a fourth specialist (say `@qa`) doesn't bloat the other three.

### 8.2 Parallel tool calls are an LLM-level capability

Modern Claude models can emit *multiple `tool_use` blocks in a single assistant message* when the calls are independent. The runtime (Claude Code or the SDK) respects that and dispatches concurrently. The Lead's playbook (`CLAUDE.md`) explicitly instructs **"three `Task` tool calls in a single response"** — without that nudge, models often serialise out of habit.

You can verify the parallelism is real by looking at adjacent timestamps in `output/LOG.md` from different agents — e.g. `08:12:55 frontend Write main.tsx` and `08:12:55 backend Write tsconfig.json` happening in the same wall-clock second.

### 8.3 Tool isolation is enforced by the runtime, not by the prompt

`tools: Read, Write, Edit` on the `@devops` subagent is an **allowlist** at the schema level. Claude Code does not even surface `Bash` to that subagent's tool definitions. The model cannot call a tool it cannot see. This is much stronger than a prompt instruction like "please don't deploy" — it's structurally impossible.

This pattern is what makes "an agent that writes IaC but cannot deploy" a real, enforceable boundary rather than a polite request.

### 8.4 The PostToolUse hook gives you full observability

`.claude/settings.json` registers a hook:

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "*",
        "hooks": [
          {
            "type": "command",
            "command": "${CLAUDE_PROJECT_DIR}/.claude/hooks/log-tool-use.sh"
          }
        ]
      }
    ]
  }
}
```

`matcher: "*"` means "fire for every tool call". The hook receives JSON on stdin describing the call (tool name, input, response, timing). Our script (`.claude/hooks/log-tool-use.sh`) parses that with `jq` and appends a one-line entry to `output/LOG.md`.

The hook fires across subagent boundaries too — that's what gives you per-specialist tool-level entries in the log. (This behaviour is undocumented in Claude Code at the time of writing; it works empirically.) Whether the specialist is identified path-heuristically (file under `output/frontend/` → `@frontend`) because the hook payload doesn't carry a `subagent_type` field directly.

### 8.5 The Lead's review is a real second pass

After dispatching, the Lead re-reads the specialists' output files and **verifies each integration claim it locked in PLAN.md, with file:line references**. If a check fails, it dispatches a focused revision — a single `Task` call to the relevant agent, not a full restart. This is the closest analogue to a human tech lead's PR review, and it's the step that makes the pattern trustworthy at scale.

---

## 9. Production gaps

What this PoC deliberately does NOT do, and what you'd add for a real product:

| Gap | Mitigation in production |
|---|---|
| No retries / eval loops | Wrap each specialist in an automated correctness check; re-dispatch on failure. |
| No cost cap | Set `maxTurns` per subagent in frontmatter + monitor session-level token spend. |
| No human-in-the-loop gates | Use `permissionMode: "default"` with a `canUseTool` callback to pause for review. |
| No persistent state | Stream messages to a JSONL log; persist intermediate artefacts to S3/DB. |
| No sandboxing | Run inside a container; use git worktrees per dispatch to isolate filesystem effects. |
| No structured contracts | Replace `PLAN.md` (freeform Markdown) with a JSON schema the Lead validates against. |
| Specialists can't run their own code | Give `@backend` a scoped `Bash(npm:*)` allowlist so it can `npm test` and self-verify. |
| Single failure point: the Lead | Add a second "reviewer" agent that critiques the Lead's PLAN.md before dispatch. |

---

## 10. Running the generated app locally (the URL shortener)

After a successful orchestration run, `output/backend/` and `output/frontend/` contain a fully runnable URL shortener. Here's how to start it.

### Two-terminal recipe

**Terminal 1 — Backend on port 3001:**

```bash
cd output/backend
npm install
npm run dev
```

When ready you'll see:

```
URL Shortener API running on http://localhost:3001
BASE_URL: http://localhost:3001
```

`npm run dev` uses `tsx watch` — edit any file in `src/` and the server restarts.

**Terminal 2 — Frontend on port 5173:**

Open a *new* terminal (don't kill the backend):

```bash
cd output/frontend
npm install
npm run dev
```

When ready:

```
VITE v5.x  ready in ~300ms
➜  Local:   http://localhost:5173/
```

### Test it works

Option A — quick smoke-test via curl:

```bash
curl -X POST http://localhost:3001/api/shorten \
  -H 'Content-Type: application/json' \
  -d '{"url":"https://example.com"}'
# Expected: {"code":"...","shortUrl":"http://localhost:3001/...","originalUrl":"https://example.com"}

# Follow the redirect:
curl -i http://localhost:3001/<the-code-from-above>
# Expected: HTTP/1.1 302 Found, Location: https://example.com
```

Option B — use the actual UI:

1. Open **http://localhost:5173** in your browser.
2. Paste a URL into the form (e.g. `https://anthropic.com`), click **Shorten**.
3. You'll see an inline success row with the short URL and a copy button.
4. The same row appears in the "Recents" list, which persists in `localStorage`.
5. Clicking the short URL opens the original in a new tab (a 302 via the backend).
6. Refresh — Recents survive. Restart the backend — Recents still show on the FE, but clicking them returns 404 (the BE's in-memory `Map` is wiped on every restart; this is a documented PoC limitation).

### Stopping

`Ctrl+C` in each terminal. Vite stops instantly; `tsx watch` takes a beat.

### Common issues

- **Port already in use**: `lsof -i :3001` or `lsof -i :5173` to find the offender. Change ports with `PORT=3002 npm run dev` (BE) + `VITE_API_BASE_URL=http://localhost:3002 npm run dev` (FE).
- **Frontend shows "Network Error"**: confirm Terminal 1 is still running. CORS is set to allow any localhost origin, so this is almost always a dead backend, not a CORS issue.
- **Recents returning 404 after restart**: expected. In-memory store, by design. Swap `output/backend/src/store.ts` for a DynamoDB-backed implementation if you want durability — the `@devops` stack already provisions the table.

### What you can't do without an AWS account

The `output/infra/` directory contains a real CDK stack. Running `cd output/infra && npm install && npx cdk deploy` would (after `cdk bootstrap` once) provision Lambda + DynamoDB + API Gateway + S3 + CloudFront in `eu-west-1`. **The `@devops` agent could not deploy this itself** — it had no `Bash` tool — so no AWS resources have been touched. See `output/infra/DEPLOYMENT.md` for the exact deploy command, IAM requirements, and rough monthly cost estimate.

---

## 11. Alternative: the SDK path

If you don't have a Claude subscription but you do have an API key, you can run the same orchestration unattended as a Node process. This is also what you'd use to ship a product that supervises agents.

```bash
cp .env.example .env
# Edit .env, paste a real ANTHROPIC_API_KEY (lines starting with # are comments)
npm install
npm start
```

The entry point is `src/orchestrator.ts`. It uses `@anthropic-ai/claude-agent-sdk@0.3.x` and defines the same four agents inline (in TypeScript) instead of via Markdown files. Same prompts (mirrored in `src/prompts.ts`), same task spec, same outputs.

Expect roughly **$0.30–$2** of metered API spend per run (mostly Sonnet — the Lead's Opus usage stays small because it doesn't write code).

---

## 12. Adapting and extending

- **Change the task:** edit `tasks/url-shortener.md`, restart `claude`, type `go` again. The same team will build whatever you spec.
- **Add a specialist:** create another `.md` file in `.claude/agents/`. Reference its `name` from `CLAUDE.md` and bump the team table at the top of this README.
- **Give a specialist Bash:** add `Bash` (or a scoped variant like `Bash(npm:*)`) to its `tools` frontmatter. Be deliberate — this is the line between "can write code" and "can execute on your machine".
- **Capture more in the log:** extend `.claude/hooks/log-tool-use.sh` to handle additional tool names or richer payloads. The hook receives the full tool input/response in stdin JSON.
- **Switch from Markdown subagents to programmatic ones:** delete `.claude/agents/*.md` and pass an `agents: { ... }` object to `query()` in `src/orchestrator.ts`. Same primitive either way.

---

## 13. Verified against

- Claude Code `2.1.x`
- `@anthropic-ai/claude-agent-sdk@0.3.143` (Option 2 only)
- Subagent frontmatter and hook schema: https://code.claude.com/docs/en/sub-agents and https://code.claude.com/docs/en/hooks
- Demo run captured on 2026-05-16; the timestamps in section 6 are from that run.

---

## Licence

MIT. Do whatever — though if you build something interesting with this pattern I'd love to hear about it.
