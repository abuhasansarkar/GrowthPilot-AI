import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";
import { queueName } from "../../packages/contracts";
import { settings } from "../../packages/providers";
import { scanQueue } from "../../packages/contracts/hub";
import { deliveryQueue } from "../../packages/contracts/calendar";
import { processScan } from "./scan";
import { claim, processDelivery, unclaim } from "./delivery";
import { claimTasks, processTask, type Task } from "./automation";
import { runInsights } from "./insights";
import { inLanes } from "./lanes";
import { maintainHourly } from "./maintain";
import { assertReady } from "../../packages/providers/environment";
import { report } from "../../packages/providers/errors";
import { db } from "../../packages/db";
assertReady("worker");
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
const deliveries = new Queue(deliveryQueue, { connection });
deliveries.on("error", reportQueueError);
const sender = new Worker(
  deliveryQueue,
  async (job) => {
    if (job.name !== "deliver") throw Error("Unexpected delivery task");
    await processDelivery(job.data);
  },
  { connection, concurrency: 4 },
);
sender.on("error", reportQueueError);
// The lease expires and the database decides what happens next.
sender.on("failed", (_, e) => report(e, "delivery"));
let dispatching = false;
async function dispatch() {
  if (dispatching || connection.status !== "ready") return;
  dispatching = true;
  try {
    for (const job of await claim())
      try {
        await deliveries.add("deliver", job, {
          jobId: job.token,
          attempts: 1,
          removeOnComplete: 100,
          removeOnFail: 100,
        });
      } catch {
        await unclaim(job);
      }
  } catch {
    if (Date.now() - lastWarning > 10000) {
      console.warn("Dispatcher unavailable");
      lastWarning = Date.now();
    }
  } finally {
    dispatching = false;
  }
}
const ticker = setInterval(() => void dispatch(), 2000);
// Rules, batches and mail use database leases and need no queue.
function poll(imports: boolean, run: (task: Task) => Promise<unknown>) {
  let busy = false;
  return setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await inLanes(await claimTasks(undefined, imports), (task) =>
        run(task).catch((e: unknown) => report(e, "task " + task.kind)),
      );
    } catch {
      if (Date.now() - lastWarning > 10000) {
        console.warn("Automation unavailable");
        lastWarning = Date.now();
      }
    } finally {
      busy = false;
    }
  }, 2000);
}
const helper = poll(false, (task) => processTask(task));
const importer = poll(true, (task) => runInsights(task));
scanner.on("failed", (_, e) => report(e, "scan"));
const rest = maintainHourly();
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
    scanner.isRunning() &&
    sender.isRunning()
  )
    void connection.set("foundation:heartbeat", "ok", "EX", 7).catch(() => {});
}, 2000);
async function stop() {
  clearInterval(beat);
  clearInterval(ticker);
  clearInterval(helper);
  clearInterval(importer);
  rest();
  await Promise.all([worker.close(), scanner.close(), sender.close()]);
  await deliveries.close();
  await db.$disconnect();
  connection.disconnect();
}
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
