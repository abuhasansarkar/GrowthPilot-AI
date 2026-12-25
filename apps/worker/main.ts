import { Worker } from "bullmq";
import { Redis } from "ioredis";
import { queueName } from "../../packages/contracts";
import { settings } from "../../packages/providers";
const connection = new Redis(settings().REDIS_URL, {
  maxRetriesPerRequest: null,
});
connection.on("error", () => {});
const worker = new Worker(
  queueName,
  async (job) => {
    if (job.name !== "probe") throw Error("Unsupported job");
    return "pong";
  },
  { connection },
);
let lastWarning = 0;
worker.on("error", () => {
  if (Date.now() - lastWarning > 10000) {
    console.warn("Queue unavailable");
    lastWarning = Date.now();
  }
});
const beat = setInterval(() => {
  if (connection.status === "ready" && worker.isRunning())
    void connection.set("foundation:heartbeat", "ok", "EX", 7).catch(() => {});
}, 2000);
async function stop() {
  clearInterval(beat);
  await worker.close();
  connection.disconnect();
}
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
