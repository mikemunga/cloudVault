//1: UnrecoverableError (Fail Fast on Permanent Errors)
//* The problem with retrying every error: If a job fails because a network request timed out, retrying 3 times makes sense. If a job fails because the file ID doesnt't exist in PostgreSQL or the file is corrupt, retrying 3 times wastes CPU and delays marking the job FAILED

//* How UnrecoverableError Solves it: Imported from "bullmq" (import {UnrecoverableError} from "bullmq"), throwing new UnrecoverableError ("File record missing") tells BullMQ "skip all remaining attempts and move this job straight to failed immediately."

//2: Graceful Shutdown (SIGINT /SIGTERM + worker.close())
//(SIGINT..signal interupt, SIGTERM..signal Terminate)
//The problem during deploys or Ctrl + C: If your server stops abruptly while a worker is halfway through updating PostgreSQL or processing a payment, the job gets cot off mid-flight
//How worker.close() solves it: Calling await worker.close() tells the worker to stop pulling any new jobs from Redis, wait for currently active jobs to finish, and only then close the Redis connection and exit cleanly

//3: Delayed & Scheduled Jobs (delay & repeat)
//delay (One-off future execution) Passing { delay: 5000} in milliseconds to queue.add(...) runs the job straight into BullMq's internal ZSET delayed set (score = now + 5000) so it stays invisible to workers until 5 seconds later-Ideal for   expiring unpaid M-Pesa STK checkouts or sending follow-up reminders.
//repeat (Recurring cron jobs): Passing {repeat: {every: 6000}} or {repeat: {pattern: "0 2 * * *"}} schedules a recurring job automatically without needing an external OS cron daemon

//4: Parent-Child Workflows (FlowProducer)
//The problem with multi-step pipelines: Suppose uploading a video requres (Step 1) virus scan AND (step 2) thumbnail generation to both finish before (step 3) marking the file 'REDAY' and notifying the user
//How FlowProducer solves it: You define a tree (parent job + childresn array), BullMQ holds the parent job in a "waiting-children" state and automatically promotes it to "waiting" only after every child job completes-and the parent can even read all children's return values via await job.getChildrenValues();

import { Queue, Worker, FlowProducer, UnrecoverableError} from "bullmq";
const bullConnection = {
    host: "127.0.0.1",
    port: 6379,
    maxRetriesPeRequest: null,
}
const STEP_QUEUE = "cloudvault-pro-steps";
const FINAL_QUEUE = "cloudvault-pro-finalize";

const stepQueue = new Queue(STEP_QUEUE, {
    connection: bullConnection,
    defaultJobOptions: {
        attempts: 3,
        backoff: {
           type: "fixed", delay: 3000 
        },
        removeOnComplete: 20,
        removeOnFail: 20,
    }
});

const finalQueue = new Queue (FINAL_QUEUE, {
    connection: bullConnection,
    defaultJobOptions: {removeOnComplete: 20, removeOnFail: 20}
});

//1. Worker for child steps + delayed jobs + UnrecoverableError demo
const stepWorker = new Worker (
    STEP_QUEUE,
    async (job) => {
        if(job.name === "virus-scan" && job.data.corrupt) {
            throw new UnrecoverableError("Corrupt file signature - do NOT retry");
        }

        if(job.name === "expire-checkout") {
            console.log(`[Delayed Job] Fired after ${Date.now() - job.timestamp}ms`, job.data);
            return {expired: true}
        }

        console.log(`[Child Step: ${job.data} Completed for]`, job.data.field);
        return {step: job.name, ok: true}
    },
    {connection: bullConnection, concurrency: 2}
)

//2. Worker for Parent job (runs ONLY after all FlowProducer children finish)

const finalWorker = new Worker(
FINAL_QUEUE,
async (job) => {
    const childreResults = await job.getChildrenValues();
    console.log(`[Parent Finalize] All children done for ${job.data.field}`);
    return {status: "READY", childreResults}
},
{connection: bullConnection}
)
let unrecoverableCaught = false;
let delayedDone = false;
let flowDone = false;

const allProDemosFinished = new Promise<void>((resolve) => {
  const checkDone = () => {
    if (unrecoverableCaught && delayedDone && flowDone) resolve();
  };
  stepWorker.on("failed", (job, err) => {
    console.log(
      `[Failed Event] "${job?.name}" failed on attempt ${job?.attemptsMade}/${job?.opts.attempts}: ${err.message}`
    );
    if (job?.data?.corrupt) {
      unrecoverableCaught = true;
      checkDone();
    }
  });
  stepWorker.on("completed", (job) => {
    if (job.name === "expire-checkout") {
      delayedDone = true;
      checkDone();
    }
  });
  finalWorker.on("completed", () => {
    flowDone = true;
    checkDone();
  });
  
});

// 3. Graceful Shutdown Hook (SIGINT = Ctrl+C, SIGTERM = Docker/server restart)
const gracefulShutdown = async (signal: string) => {
  console.log(`\nReceived ${signal} — waiting for active jobs to finish...`);
  await stepWorker.close();
  await finalWorker.close();
  await stepQueue.close();
  await finalQueue.close();
  process.exit(0);
};
process.once("SIGINT", () => void gracefulShutdown("SIGINT"));
process.once("SIGTERM", () => void gracefulShutdown("SIGTERM"));

// --- RUN ALL 3 PRO DEMOS ---

// Demo A: Permanent error -> fails on attempt 1 of 3 with zero retries
await stepQueue.add("virus-scan", { fileId: "bad-99", corrupt: true });

// Demo B: Delayed job -> waits 1,200ms in Redis ZSET before running
await stepQueue.add(
  "expire-checkout",
  { checkoutId: "mpesa-chk-77" },
  { delay: 1200 }
);

// Demo C: FlowProducer -> runs 2 children first, then automatically runs parent
const flowProducer = new FlowProducer({ connection: bullConnection });
await flowProducer.add({
  name: "finalize-upload",
  queueName: FINAL_QUEUE,
  data: { fileId: "video-500" },
  children: [
    { name: "virus-scan", queueName: STEP_QUEUE, data: { fileId: "video-500" } },
    { name: "make-thumbnail", queueName: STEP_QUEUE, data: { fileId: "video-500" } },
  ],
});

await allProDemosFinished;

// Clean exit
await flowProducer.close();
await stepWorker.close();
await finalWorker.close();
await stepQueue.close();
await finalQueue.close();