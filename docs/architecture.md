# ShadowDeps — Architecture

ShadowDeps is a supply-chain security sentinel built on the TrueForge agent
harness. A user drops a package manifest and ShadowDeps audits every dependency
across four risk dimensions in parallel, merges the findings into a weighted
risk score, renders a live dashboard, and waits for human approval before any
GitHub write.

## High-level flow

```
┌─────────────┐   manifest    ┌──────────────────────────────────────────────┐
│   Chat UI   │ ────────────▶ │                 TrueForge                    │
│  (user)     │               │  ┌────────────────────────────────────────┐  │
└─────────────┘               │  │           ShadowDeps (root)            │  │
                              │  │  parse manifest → spawn sub-agents     │  │
                              │  └───────┬──────────┬──────────┬──────────┘  │
                              │          │ parallel │          │            │
                              │          ▼          ▼          ▼            │
                              │   ┌──────────┐ ┌──────────┐ ┌──────────┐    │
                              │   │Typosquat │ │Maintainer│ │  CVE /   │    │
                              │   │  Hunter  │ │  Ghost   │ │Advisory  │    │
                              │   └────┬─────┘ └────┬─────┘ └────┬─────┘    │
                              │        │            │            │          │
                              │        └──────┬─────┴────────────┘          │
                              │               ▼                             │
                              │        ┌──────────────┐                     │
                              │        │ License Trap │                     │
                              │        └──────┬───────┘                     │
                              │               ▼                             │
                              │   merge → sandbox scoring → Generative UI   │
                              │   → approval gate → GitHub issue / PR       │
                              └──────────────────────────────────────────────┘
```

## Components

### 1. MCP servers
- **Exa** (`preload: true`) — web/permutation lookups for typosquat detection
  and advisory research. No auth required for the demo.
- **GitHub** (`preload: false`, gated) — creates issues / opens fix PRs. All
  `@write` / `@destructive` tools require approval.
- **OSV** / **NVD** (`preload: true`) — advisory sources for the CVE scanner.

### 2. Dynamic sub-agents (one level deep, parallel)
The root agent calls `create_sub_agent` four times in parallel, one per risk
dimension. Each returns a structured JSON report. A failing sub-agent is
recorded and the audit continues.

### 3. Sandbox (Code Mode)
The merged findings are written to JSON and scored by `src/sandbox-scorer.py`
inside the sandbox. Weights: typosquat 40%, CVE 30%, abandoned 20%, license 10%.
Daytona is the only sandbox provider — documented but not required for the demo.

### 4. Generative UI
The root agent renders a live dashboard: a dependency table with per-dimension
flags and risk scores, plus an overall risk dial.

### 5. Approval gate
`require_approval_for_tools: ["@write", "@destructive"]` on the GitHub server
emits `tool.approval_required`. The turn resumes with `user.tool_approval`.
No GitHub write happens without explicit user approval.

### 6. Sessions
Sessions persist in SQLite, so an audit can be resumed across restarts.

## SDK wrapper (`src/trueforge.ts`)
Minimal TypeScript client: `createAgent`, `startSession`, `streamTurns`
(SSE/NDJSON event stream), and `handleApproval` for the approval gate.
See `src/demo.ts` for a runnable end-to-end example.
