//Lua Atomic Delayed-job Claim on a ZSET
//Why ZRANGEBYSCORE + ZREM needs lua when multiple workers poll a delayed:queue:
//* The race without Lua:
//1: Worker 1 and worker 2 both run ZRANGEBYSCORE queue:delayed 0 now LIMIT 0 1 at the exact same millisecond

//2: Both workers read "job:201" before eithers calls ZREM
//3: Both workers run "job:201" twice (double-charging a user or sending duplicate notifications)

//How Lua makes claiming 100% atomic
//1: Inside one Lua script, call redis.call("ZRANGEBYSCORE", KEYS, "-inf", ARGV, "LIMIT", 0, 1) to peek at the sigle oldest due job
//2: If the list is non-empty (#jobs > 0 -n Lua, # gets the length of a table/array!) immediately call redis.call("ZREM", KEYS, jobs) and return jobs
//3: Because no other client can run between ZRANGEBYSCORE and ZREM, only one worker ever receives "job:201", while the second worker receives nil (null in Node)

//ZRANGE key 0 1 (start index, stop index) both numbers are positive so 0 to 1 return 2 items (indx 0 and index 1)
//""
// NB..ZRANGEBYSCORE:..LIMIT, 0, 1...(0=offset ie skip 0)...(1=count how many items to return)

//redis.call("ZRANGEBYSCORE",...) inside lua always returns a 1-based lua table(array), even when only 1 item or 0 match
//when 1 job matches: jobs is ("job:501"), its length #jobs is 1, and you access that job with jobs[1] becasue Lua tables start and index 1
//when O jobs match: jons is an empty Lua table {} with length #jobs === 0, ehich is why we chaeck if #jobs>0 before reading jobs[1]
//lua uses # prefix operator to get length of a table/array or string
import { Redis } from "ioredis";

declare module "ioredis" {
    interface RedisCommander<Context> {
        claimDueJob(queueKey: string, nowTimestampMs: number) : Promise<string | null>;
    }
}

const redis = new Redis("redis://127.0.0.1:6379");

redis.defineCommand("claimDueJob", {
    numberOfKeys: 1,
    lua: `
    -- -inf and +inf stand for negative infinity and positive infinity in Redis Sorted Sets (ZSET)

    -- 0, 0 (start index 0, start index 1) skip 0(offset) matching items


    local jobs = redis.call("ZRANGEBYSCORE", KEYS[1], "-inf", ARGV[1], "LIMIT", 0, 1)

    if #jobs > 0 then
    redis.call("ZREM", KEYS[1], jobs[1])
    return jobs[1]
    end

    return nil --becomes null in Node.js when no due jobs are ready
    `
});

const queueKey = "queue:delayed:uploads";
await redis.unlink(queueKey);

const now = Date.now();

await redis.zadd(
    queueKey,
    now - 5000, "job:501",
    now - 1000, "job:502",
    now + 60000, "job:503"
);

const workerClaims = await Promise.all(
    Array.from({length: 5}, (_, index) => 
    redis.claimDueJob(queueKey, now).then((claimedJob) => ({
        worker: `Worker-$${index + 1}`,
        claimedJob
    }))
    )
);

const remainingInQueue = await redis.zrange(queueKey, 0, -1, "WITHSCORES")
console.table(workerClaims);
console.log({remainingInQueue})
await redis.quit()