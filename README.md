# harness-trueforge

![Hackathon](https://img.shields.io/badge/Agent%20Harness%20Hackathon-2026-blue)
![TrueForge](https://img.shields.io/badge/TrueForge-standalone-6f42c1)
![Status](https://img.shields.io/badge/status-scaffold-yellow)

> **ShadowDeps hunts supply-chain ghosts before they ship.**

Drop a package manifest (`package.json`, `requirements.txt`, `pyproject.toml`,
`Cargo.toml`) and ShadowDeps audits every dependency in parallel across four
risk dimensions — **typosquatting**, **maintainer abandonment**, **CVEs /
advisories**, and **license traps** — then merges the findings into a weighted
risk score, renders a live dashboard, and waits for human approval before
opening a GitHub issue or pinning a fix PR.

Built for **The Agent Harness Hackathon** on **TrueForge**.

---

## Architecture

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

See [docs/architecture.md](docs/architecture.md) for details.

---

## Tech stack

- **TrueForge** (standalone, `npx @truefoundry/trueforge`, port 8790, SQLite)
- **TypeScript** SDK wrapper (`src/trueforge.ts`) + `tsx` runner
- **Python** sandbox scorer (`src/sandbox-scorer.py`)
- **MCP servers**: Exa (web/permutation lookups), GitHub (gated writes),
  OSV + NVD (advisories)

## TrueForge features used

| Feature | How ShadowDeps uses it |
| --- | --- |
| **MCP servers** | Exa (preloaded) for typosquat/advisory research; GitHub (gated) for issue/PR writes; OSV + NVD for CVEs |
| **Sandbox** | Runs `src/sandbox-scorer.py` (Code Mode) to compute weighted risk scores |
| **Sub-agents** | Four parallel sub-agents (one level deep) — Typosquat Hunter, Maintainer Ghost, CVE/Advisory Scanner, License Trap |
| **Approval** | `require_approval_for_tools: ["@write", "@destructive"]` on GitHub; no write without `user.tool_approval` |
| **Sessions** | Persist in SQLite — audits resume across restarts |

---

## Setup

### 1. Start TrueForge standalone

```bash
npx @truefoundry/trueforge
```

Runs on `http://localhost:8790` with a SQLite session store.

### 2. Connect your model

Edit `agent.json` (and `agents/shadowdeps/agent.json`) and replace
`REPLACE_WITH_YOUR_MODEL` with your provider/model, e.g.
`anthropic/claude-sonnet-4-6`. Set `PROVIDER_API_KEY` in `.env` if needed.

### 3. Connect MCP servers

- **Exa** — no auth required for the demo (preloaded).
- **GitHub** — set `GITHUB_PAT` in `.env` (used for issue/PR writes, gated).
- **Daytona** — the only sandbox provider; set `DAYTONA_KEY` if you want
  sandboxed execution outside the local sandbox. Documented but not required
  for the demo.

```bash
cp .env.example .env   # then fill in your values
```

### 4. Register the agent

```bash
# Option A — via curl
curl -X POST http://localhost:8790/agents \
  -H "content-type: application/json" \
  -d @agent.json

# Option B — via the SDK
npm install
npm run demo
```

### 5. Run the demo

Send the vulnerable demo manifest to the agent:

```
Audit this package manifest for supply-chain risk:
examples/vulnerable/package.json
```

Or run the sandbox scorer standalone:

```bash
npm run score:demo   # scores examples/vulnerable/findings.demo.json
```

---

## Demo flow (3 minutes)

See [docs/demo-script.md](docs/demo-script.md) for the full script. In short:

1. Register the agent (curl or SDK).
2. Drop `examples/vulnerable/package.json`.
3. Watch the four sub-agents fire **in parallel**.
4. See the sandbox scoring + Generative UI dashboard.
5. Approve (or deny) the GitHub write at the approval gate.

The demo manifest contains: `expresss` (typosquat of `express`),
`left-pad@0.0.3` (abandoned), `lodash@4.17.20` (CVE), and `gpl-violator`
(GPL-3 license trap).

---

## Qodo Code Review Evidence

> **TEMPLATE — do not treat as a real link.**
>
> This section will link to the first merged pull request after Qodo Code
> Review is installed on this repository. To populate it:
>
> 1. Install the **Qodo Merge** GitHub app on `pragnyanramtha/harness-trueforge`.
> 2. Open a PR from the `feat/shadowdeps-scaffold` branch.
> 3. Let Qodo review it, address the findings, and merge.
> 4. Replace the placeholder below with the merged PR URL and a one-line
>    summary of what Qodo caught and how it was fixed.
>
> **Merged PR:** `<!-- TODO: link to first merged PR after Qodo install -->`

---

## Repository layout

```
agent.json                     # ShadowDeps agent manifest (root)
agents/shadowdeps/agent.json   # same manifest (agent dir)
examples/vulnerable/           # demo manifests + sample findings
  package.json
  requirements.txt
  pyproject.toml
  findings.demo.json
src/
  trueforge.ts                 # TrueForge SDK wrapper
  demo.ts                      # end-to-end SDK demo
  sandbox-scorer.py            # weighted risk scorer (runs in sandbox)
docs/
  architecture.md
  demo-script.md
```

---

## License

MIT — demo manifests are intentionally vulnerable and for demonstration only.
