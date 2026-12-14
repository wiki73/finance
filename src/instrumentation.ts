/// Starts the durable background classification loop in the Node.js runtime.
/// The worker is idempotent and is also kicked after every enqueue, so a missed
/// interval only delays classification instead of losing it.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  const { startAiWorker } = await import("./lib/ai/worker");
  startAiWorker();
}
