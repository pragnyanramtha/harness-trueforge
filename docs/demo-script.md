# ShadowDeps — Demo Script (3 minutes)

A tight, judge-friendly walkthrough. Run the TrueForge standalone server first.

## 0. Prereqs (done before the demo)

```bash
# Terminal 1 — start TrueForge standalone (SQLite-backed, port 8790)
npx @truefoundry/trueforge

# Terminal 2 — install SDK deps
npm install
```

## 1. Register the agent (30s)

```bash
# Option A — via curl
curl -X POST http://localhost:8790/agents \
  -H "content-type: application/json" \
  -d @agent.json

# Option B — via the SDK
npm run demo
```

Show the agent manifest (`agent.json`) on screen: 4 MCP servers (Exa preloaded,
GitHub gated), sandbox enabled, dynamic sub-agents, generative UI.

## 2. Drop the vulnerable manifest (60s)

Send the demo manifest to the agent:

```
Audit this package manifest for supply-chain risk:
examples/vulnerable/package.json
```

Call out what the agent should find:
- `expresss` → **typosquat** of `express` (Levenshtein distance 1)
- `left-pad@0.0.3` → **abandoned** (no release in 12+ months)
- `lodash@4.17.20` → **CVE** (prototype pollution, fixed in 4.17.21)
- `gpl-violator` → **license trap** (GPL-3 copyleft vs MIT project)

## 3. Watch the parallel sub-agents (45s)

Point out the four sub-agents firing **in parallel** (one level deep):
Typosquat Hunter, Maintainer Ghost, CVE/Advisory Scanner, License Trap.
Each returns a structured JSON report.

## 4. Sandbox scoring + Generative UI (30s)

The root agent merges reports and runs `src/sandbox-scorer.py` **in the sandbox**
(Code Mode). Show the weighted output (typosquat 40 / CVE 30 / abandoned 20 /
license 10) and the **Generative UI dashboard**: dependency table + overall risk dial.

## 5. Approval gate before GitHub write (15s)

The agent proposes pinning fixes (e.g. `lodash@4.17.21`) and **waits for approval**
before touching GitHub. Approve → it creates the issue / opens the fix PR via the
GitHub MCP server. Deny → nothing is written.

## 6. Close

Summarize the overall risk score and the top remediation actions.
