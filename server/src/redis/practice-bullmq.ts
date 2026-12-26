//BullMQ
//1: What Problem BullMQ Solves
//I: HTTP request must stay fast (<100ms): Heavy or slow tasks (virus scanning, generating thumbnails, sending emails, verifying external M-Pesa callbacks) should never an HTTP response

//II: Fire-and-forget in Node memory (setTimeout / unwaited promises) loses jobs:  If your Node process restarts or crashes, anything only in Node's memory disappears

//III: BullMQ persists jobs inside Redis (cloudvault-redis): Using the exact Redis strucures (HASH for job payloads, LIST for waiting/active jobs, ZSET for delayed/retry timestamps) and atomic Lua scripts, BullMQ guarantees jobs survive restarts, retry on failure, and never double-run across multiple workers

//2: The 4 Core Building Blocks
//1: Queue (The Producer): Called inside your API route (await fileque.add("job-name", payload, options)) writes the job into Redis in < 1 ms so your API can immediately return 202 Accepted

//2: Worker (The Consumer): Runs in the background (either in the same app or separate worker process). It pulls one job at a time atomically ia Lua, runs your async(obj) => {...} processor function, and marks the job completed whenthe function returns-or failed if ith throws an error.

//3: Retries & Exponential Backoff (attempts + backof):
//I: When your processor throws an erroe (e.g, an external API times out), BullMQ checks job,attemptsMade <attempts
//II: Instead of dropping the job BullMQ places it into its internal ZSET delayed queue with a future tiemstamp (delay = 300ms, then 600, then 1200 ms for "exponential" backoff) and auto promotes it back to await when due

//4: Jod Idempotency & Memory Hygine (jobId, removeOnComplete, removeOnFail)
//I: jobId: passing a custom deterministic ID (like jobId: "files-123") tells BullMq to ignore duplicate .add(..) calls if a client or retry submits the same work twie
//II: renoveOncomplete / removeOnFail: Every job creates a HSH in Redis-setting a cap (like removeOnComplete: 50) trims old finished jobs so Redis RAM never fills up

//3. Two Golden Rules When Combining PostgreSQL + BullMQ
//I: Always COMMIT PostgreSQL before calling queue.add(...): If you enqueue the BullMQ job before PostgreSQL commits the new row, a fasr Worker can pick up the job milliseconds later, query PostgreSQL for fileId, and get 0 rows found becuse the transaction hasn't commited yet
//II: Kepp Worker handles idempotent: Because a worker could crash right after updating PostgreSQL and before telling Redis "completed" (causing BullMQ to rerun the job), write worker queries safely (e.g, UPDATE files SET stat          mm/us - 'READY" WHERE id = $1 AND status - 'PENDING')

// BullMQ Connection 
//* BullMQ opens its own internal ioredis connections under the hood rather than sharing a single Redis client
//{host: "127.0.0.1", port: 63579} tells BullMQ's Queue and Worker where your cloudvault-redis server is listening

//maxRetriesPerRequets: nul (Why Worker Crashes Without it)
//By default, ioredis throws an error if any single command wiats through more than 20 retries without an immediate reply.
//However, a BullMQ Worker intentionally uses blocking Redis commends (BZPOPMzs IN / BROPOPLPUSH) that sit open waiting until a n new job arrives in the queue
//Setting maxRetriesPerRequest: null tells ioredis "never time out or throw a max-retries error on q waiting Worker command" - otherwise BullMQ immediately logs a warning or crashes the Worker

//Why worker and Queue Use Separate Connections
//A Worker blocks its Redis connection while listening for incoming jobs

//B A Queue(producer) needs a separate non-bblocking connection so await fileQueue.add(..) can push new jobs into Redis in < 1 ms without waiting a blocked worker socket
 
import { Queue, Worker } from "bullmq";
import { Pool } from "pg";
import { Redis} from "ioredis";

//BullMQ (Node.js Library): Just ts/js code inside your node_modules it has no server of its own and talks to redis to orgize your background works

// PostgreSQL connection src of truth on port 5432

//NB BullMQ uses ioredis under the hood to connect to Redis and speak Redis's RESP protocol

//bullConection ={host: "127.0.0.1", port: 6739}: BullMQ creates and manags its own internal ioredis client instances for you....cause ioredis is already installed inside BullMQ's dependencies

//ioredis: The low-level translator that opens the TCP socket and sends raw Redis commands (SET, ZADD, EVALSHA)

//BullMQ: The high-level job manager built on top of ioredis that turns those raw Redis commands into Que.add(..), new Worker(...) automatic retries, and backoff timers

//What Breaks If you use Raw Redis Commands (RPUSH /LPOP)
//Worker crashes mid-job = lost job forever: if a worker pops a job with LPOP and your Node process crashes 2 seconds later (out of memory, server deploy, network srop), that job is gone from Redis and never runs. BullMQ tracks an "active" list plus lock heartbeats so stalled jobs are automatically recovered and re-qued

//No buil-in retries or exponential backoff: With rawa commands, you have to manually track attempt count in a HASH, calculate backoff math (300ms -> 600ms -> 1200ms) and move faile job in ZSET, runa background schedular loop to promote due retries, and move exhausted jobs into a dead-letter "failed" set

//No job deduplication, concurrency limits, or events: BullMQ gives you jobId deduplication, concurrency: 5 worker throttling, progress updates, rate-limited queues, and .on("completed" / "failed") hooks out of the box—backed by dozens of pre-tested Lua scripts...it also runs Lua scripts for you auto

//new Queue(...): A class for adding jobs (await fileQueque.add(...))
//new Worker(...): A class for listening to Redis and processing jobs in the background

//Redis (cloudvault-redis): Never executes your Ts/js code, while Redis only acts as the storage coordination hub holding the job data and state
//BullMQ (Worker class inside your Node.js app): Pulls the next job payload from Redis, passes job into your async (job) => { ... } callback fn so node.js executes your logic and then reports back to Redis whether your function succeeded or threw anerror

//if your Node.js Workr crashes mid-job: Redis never crashed-the job stays inside BullMQ's "active" set in Redis RAM with an expired lock, so when your Node Worker restarts, BullMQ detects the stalled job and auto re-runs it

//If the Redis server/container itself crashes: Redis replays the AOF log on startup to restore all waiting, delayed and active BullMQ keys back into RAM
//Queue (The Producer / Drop-off Box)
//Worker (the consumer / retriever & runner): Your Background worker pulls the next job out of Redis (await), async (job)=>{..}

//Nb  defaultOprtions (marks default setting for each job in the queue, to overide, you the options on the queue.add): {}  on queue sets the default rules (attempts, backoff, removeOnComplete, removeOnFaill) for every job stored n redis

//per-job overrides: You override defaultJobOptions on a single fileQueue.add("scan-file", data, {attempts: 5}) 
const pgPool = new Pool({
    connectionString: "postgres://postgres:localdevpassword@127.0.0.1:55432/cloudvault",
});

//Redis client for cache invalidation
const redis = new Redis("redis://127.0.0.1:6379");
//Connection to redis from BullMQ
const bullConnection = {
    host: "127.0.0.1",
    port: 6379,
    maxRetriesPerRequest: null
}


//producer Queue...seperate connection
const fileQueue = new Queue("cloudvault-file-processing", {
    connection: bullConnection,
    defaultJobOptions: {
        attempts: 3,
        //backoff (the cooldown pause BullMq waits after a job fails b4 moving it back to the queue to try again: Always waits 300ms between every retry)
        //type "exponential" (delay: 300): Doubles the cooldown after aech failyer (300ms -> 600ms -> 1200ms)
        backoff: {
            type: "exponential",
            delay: 300,
        },
        //removeonComplete: 50 tells BullMQ to keep only 50 most recent completed jobs in Redis(so you can inspect them if needed)
        removeOnComplete: 50,
        //removeOnFaill: 100 keep the last 100 failed jobs for debuging while trimming older failures auto
        removeOnFail: 100
    }
});

//"claudvault-file-processing": The queuename this worker is listening to (Must match your queue)
//worker connection separate entrance to redis
const worker = new Worker(
    "cloudvault-file-processing",
    async (job) => {
    const {fileId, userEmail} = job.data as {fileId: string, userEmail: string}

    await pgPool.query(
        `UPDATE files SET status = 'READY' WHERE id = $1 AND status = 'PENDING'`,
        [fileId]
    );

    await redis.unlink(`cache:user:${userEmail}:files:PENDING`);
    console.log("Updated in worker")
    return {fileId, statues: "READY"}
    },
    {connection: bullConnection}
)


const done = new Promise<void>((resolve) => {
    worker.on("completed", (_job, result) =>  {
        console.log("Worker completed", result);
        resolve();
    });

    worker.on("failed", (job, err) => {
        console.log(`Job ${job?.id} failed:`, err.message)
    });
});


const email = "user_1@cloudvault.local";
const userRes = await pgPool.query("SELECT id FROM users WHERE email =$1", [email])

const userId = userRes.rows[0].id;

const insertRes = await pgPool.query(
    `
    INSERT INTO files (user_id, original_name, size_bytes, status)
    VALUES ($1, $2, $3, 'PENDING')
    RETURNING id, original_name, status
    `,
    [userId, "bullmq_final Postgres.pdf", 8192]
);

const newFile = insertRes.rows[0];
console.log("Inserted into postgres:", newFile);


await fileQueue.add(
    "scan-file",
    {fileId: newFile.id, userEmail: email},
    {jobId: `file-${newFile.id}`}
)


await done;

//confirm file readiness
const verifyRes = await pgPool.query(
    `SELECT id, original_name, status FROM files WHERE id = $1`, 
    [newFile.id]
)

console.log("Verified in postgres:", verifyRes.rows[0]);

//Two Ways You Check /Handle Failure
//1: Inside the Wworker processor (throw new Error(...))..if an external api or db query throws an error or if you manually throw new Error ("..") when something is wrong, BullMQ catches it automatically, increments job,attemptsMade, and schedules a retry if attempts remain


//2 Outside via worker.on("failed", (job, error) => {...}
//BullMq fires the "failed" event after every failed attempt
//Inside that listener, you can check job.attemptsMade >= (job.opts.attempts ?? 1) to know whether it will still retry or whether all attempts are exhausted (final dead-letter failure)

worker.on("failed", (job, err) => {
    const maxAttempts = job?.opts.attempts ?? 1;
    const isFinalFailure = (job?.attemptsMade ?? 0) >= maxAttempts
//is finalFailure checks for no retries left, this is where you run fallback database query("UPDATE files SET status="FAILED" WHERE id = $1) so the user doest see 'PENDING" forever
    console.log({
        jobId: job?.id,
        attempt: job?.attemptsMade,
        maxAttempts,
        isFinalFailure,
        reason: err.message
    })
})


await worker.close();
await fileQueue.close();
await redis.quit()
await pgPool.end()

