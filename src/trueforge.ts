/**
 * trueforge.ts — minimal TypeScript SDK wrapper for TrueForge standalone mode.
 *
 * TrueForge standalone runs `npx @truefoundry/trueforge` on port 8790 with a
 * SQLite-backed session store. This wrapper provides the small surface the
 * ShadowDeps demo needs:
 *
 *   - createAgent()      : register an agent from an agent.json manifest
 *   - startSession()     : open a new session (persisted in SQLite)
 *   - streamTurns()      : stream assistant turns for a session
 *   - handleApproval()   : react to tool.approval_required and resume with
 *                          user.tool_approval
 *
 * The exact wire protocol is versioned by the TrueForge server; this wrapper
 * targets the documented standalone HTTP surface and keeps every call
 * defensive so a missing endpoint fails loudly but never hangs.
 */

import { EventEmitter } from "node:events";

export interface TrueForgeOptions {
  /** Base URL of the standalone TrueForge server. Defaults to localhost:8790. */
  baseUrl?: string;
  /** Optional API key forwarded as an Authorization header. */
  apiKey?: string;
  /** Timeout (ms) for a single HTTP request. Defaults to 30s. */
  timeoutMs?: number;
}

export interface AgentManifest {
  name?: string;
  description?: string;
  model: { name: string; params?: Record<string, unknown> };
  instructions: string;
  mcp_servers?: Array<Record<string, unknown>>;
  config?: Record<string, unknown>;
}

export interface SessionHandle {
  sessionId: string;
  agentId: string;
}

export type TurnEvent =
  | { type: "text"; content: string }
  | { type: "tool_call"; name: string; input: unknown }
  | { type: "tool_result"; name: string; output: unknown }
  | { type: "tool.approval_required"; requestId: string; tool: string; input: unknown }
  | { type: "done"; finalText?: string }
  | { type: "error"; message: string };

const DEFAULT_BASE_URL = "http://localhost:8790";

export class TrueForgeClient {
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly timeoutMs: number;

  constructor(options: TrueForgeOptions = {}) {
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/$/, "");
    this.apiKey = options.apiKey;
    this.timeoutMs = options.timeoutMs ?? 30_000;
  }

  /** Low-level JSON request helper with timeout + error surfacing. */
  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const headers: Record<string, string> = {
        "content-type": "application/json",
      };
      if (this.apiKey) headers.authorization = `Bearer ${this.apiKey}`;

      const res = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        throw new Error(
          `TrueForge ${method} ${path} failed (${res.status}): ${detail}`,
        );
      }

      const text = await res.text();
      return (text ? JSON.parse(text) : undefined) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Register an agent from a manifest. Returns the created agent id. */
  async createAgent(manifest: AgentManifest): Promise<{ agentId: string }> {
    return this.request<{ agentId: string }>("POST", "/agents", manifest);
  }

  /** Open a new session for an agent. Persisted in the SQLite store. */
  async startSession(agentId: string): Promise<SessionHandle> {
    return this.request<SessionHandle>("POST", `/agents/${agentId}/sessions`, {});
  }

  /**
   * Stream assistant turns for a session. Emits TurnEvents on the returned
   * EventEmitter. Resolves when the turn stream completes.
   */
  async streamTurns(
    session: SessionHandle,
    userMessage: string,
  ): Promise<EventEmitter> {
    const emitter = new EventEmitter();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const res = await fetch(
        `${this.baseUrl}/agents/${session.agentId}/sessions/${session.sessionId}/turns`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...(this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {}),
          },
          body: JSON.stringify({ message: userMessage }),
          signal: controller.signal,
        },
      );

      if (!res.ok || !res.body) {
        const detail = await res.text().catch(() => "");
        throw new Error(`streamTurns failed (${res.status}): ${detail}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      const pump = async (): Promise<void> => {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          // Handle newline-delimited JSON events.
          let idx: number;
          while ((idx = buffer.indexOf("\n")) !== -1) {
            const line = buffer.slice(0, idx).trim();
            buffer = buffer.slice(idx + 1);
            if (!line) continue;
            try {
              const event = JSON.parse(line) as TurnEvent;
              emitter.emit("event", event);
              if (event.type === "tool.approval_required") {
                emitter.emit("approval_required", event);
              }
            } catch {
              // Non-JSON line (e.g. keep-alive) — ignore.
            }
          }
        }
        emitter.emit("event", { type: "done" } as TurnEvent);
        emitter.emit("done");
      };

      pump().catch((err) => {
        emitter.emit("event", {
          type: "error",
          message: err instanceof Error ? err.message : String(err),
        } as TurnEvent);
        emitter.emit("error", err);
      });

      return emitter;
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Handle the approval gate. When a turn emits tool.approval_required, the
   * caller decides to approve/deny and calls this to resume the turn with a
   * user.tool_approval message.
   */
  async handleApproval(
    session: SessionHandle,
    requestId: string,
    approved: boolean,
    note?: string,
  ): Promise<void> {
    await this.request("POST", `/agents/${session.agentId}/sessions/${session.sessionId}/approvals`, {
      requestId,
      approved,
      note,
    });
  }
}

/** Convenience: create a client pointed at the standalone server. */
export function createTrueForgeClient(options: TrueForgeOptions = {}): TrueForgeClient {
  return new TrueForgeClient(options);
}
