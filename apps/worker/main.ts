import { Worker } from "bullmq";
import { Redis } from "ioredis";
import { queueName } from "../../packages/contracts";
import { settings } from "../../packages/providers";
import { scanQueue } from "../../packages/contracts/hub";
import { processScan } from "./scan";
import { db } from "../../packages/db";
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
const scanner = new Worker(
  scanQueue,
  async (job) => {
    if (job.name !== "scan") throw Error("Unexpected scan task");
    await processScan(job.data);
  },
  { connection, concurrency: 2 },
);
scanner.on("error", reportQueueError);
scanner.on("failed", () => console.warn("Scan could not be processed"));
worker.on("error", reportQueueError);
function reportQueueError() {
  if (Date.now() - lastWarning > 10000) {
    console.warn("Queue unavailable");
    lastWarning = Date.now();
  }
}
const beat = setInterval(() => {
  if (
    connection.status === "ready" &&
    worker.isRunning() &&
    scanner.isRunning()
  )
    void connection.set("foundation:heartbeat", "ok", "EX", 7).catch(() => {});
}, 2000);
async function stop() {
  clearInterval(beat);
  await Promise.all([worker.close(), scanner.close()]);
  await db.$disconnect();
  connection.disconnect();
}
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
