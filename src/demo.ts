/**
 * demo.ts — end-to-end SDK demo for ShadowDeps.
 *
 * Assumes a TrueForge standalone server is running on http://localhost:8790
 * (`npx @truefoundry/trueforge`). It:
 *   1. Loads agent.json and registers the ShadowDeps agent.
 *   2. Starts a session.
 *   3. Streams a turn that drops the vulnerable demo manifest.
 *   4. Demonstrates the approval gate: when tool.approval_required fires,
 *      it pauses and resumes with user.tool_approval.
 *
 * Run:  npm run demo
 */

import "dotenv/config";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createTrueForgeClient, type AgentManifest, type TurnEvent } from "./trueforge.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");

async function main(): Promise<void> {
  const baseUrl = process.env.TRUEFORGE_URL ?? "http://localhost:8790";
  const apiKey = process.env.PROVIDER_API_KEY;
  const client = createTrueForgeClient({ baseUrl, apiKey });

  // 1. Register the agent from the manifest.
  const manifest = JSON.parse(
    readFileSync(join(ROOT, "agent.json"), "utf-8"),
  ) as AgentManifest;
  console.log(`Registering agent "${manifest.name}" at ${baseUrl} ...`);
  const { agentId } = await client.createAgent(manifest);
  console.log(`Agent registered: ${agentId}`);

  // 2. Start a session.
  const session = await client.startSession(agentId);
  console.log(`Session started: ${session.sessionId}`);

  // 3. Stream a turn with the vulnerable demo manifest.
  const manifestPath = join(ROOT, "examples/vulnerable/package.json");
  const demoManifest = readFileSync(manifestPath, "utf-8");
  const prompt = `Audit this package manifest for supply-chain risk:\n\n${demoManifest}`;

  console.log("\nStreaming turn ...\n");
  const emitter = await client.streamTurns(session, prompt);

  emitter.on("event", (event: TurnEvent) => {
    switch (event.type) {
      case "text":
        console.log(`[assistant] ${event.content}`);
        break;
      case "tool_call":
        console.log(`[tool] ${event.name}(${JSON.stringify(event.input)})`);
        break;
      case "tool.approval_required":
        console.log(
          `\n[APPROVAL REQUIRED] tool=${event.tool} requestId=${event.requestId}`,
        );
        // Demo auto-approves. In production, surface this to the user.
        void client
          .handleApproval(session, event.requestId, true, "auto-approved by demo")
          .then(() => console.log("[approval] resumed turn"));
        break;
      case "done":
        console.log("\n[stream complete]");
        break;
      case "error":
        console.error(`[error] ${event.message}`);
        break;
      default:
        break;
    }
  });

  emitter.on("error", (err: Error) => {
    console.error("Stream error:", err.message);
    process.exitCode = 1;
  });
}

main().catch((err) => {
  console.error("Demo failed:", err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
