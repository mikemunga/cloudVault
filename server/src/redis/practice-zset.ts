//Redis Sorted Set (ZSET);
//Unique members + floating-point score: Like a SET, every member string inside a ZSET is unique-but each member carries a numeric score, and Redis Keeps all members continously sorted from lowest score to highest score O(log N) time.

//Real-world backend use cases:
//Leaderboards & rankings: Member = "user:42", score = points or upload count
//Delayed job queues & retry schedulers: Member = "job:105", score = Unix timestamp (Date.now() + 30_000) when the job becomes ready to run

//Sliding-window rate limiter: Member = unique request ID, score = request timestamp in milliseconds - letting you prune expired timestamps with ZREMRANGEBYSCORE and count remaining request with ZCARD

//Core ZSET commands:
//1: ZADD key score member: Inserts a member with score, or updates its score if the member already exists;

//2: ZINCBY key increament a member: Atomically adds to a mamber's score (creates it at increment if missing);

//ZRANGE key start stop / ZREVRANGE key start stop (with WITHSCORES): Reads ranked slices from lowest-to-highest or highest-to-lowest

//ZRANGESCORE key min max: Fetches all members whose score falls inside a numerc range (ie all, delayed jobs whose scheduled timestamps is <=now)

//ZREM key member: Removes a member in O(log N) time

import { Redis } from "ioredis";
const redis = new Redis("redis://127.0.0.1:6379");
await redis.unlink("leadership:uploads", "queue:delayed:repairs");

await redis.zadd(
    "leaderboard:uploads",
    12, "user:1",
    45, "user:2",
    28, "user:3"
);

const updatedScore = await redis.zincrby("leaderboard:uploads", 40, "user:1");

//ZREVRANGE...WITHSCORES: read top 2 highest-scoring users from index 0 to 2 

const topUser = await redis.zrevrange("leaderboard:uploads", 0,2, "WITHSCORES");

//Delayed job pattern : score = Unix timestamp (ms) when each job becomes due to run

const now = Date.now();
await redis.zadd(
    "queue:delayed:repairs",
    now -5000, "job:201", //due 5 seconds ago (ready now)
    now -1000, "job:202", //due i seconds ago (ready now)
    now + 60000, "job:202" //due 60 seconds in future
);

const dueJobs = await redis.zrangebyscore("queue:delayed:repairs", 0, now);

const claimedCount = await redis.zrem("queue:delayed:repairs", ...dueJobs);

console.log({
    updatedScore,
    topUser,
    dueJobs,
    claimedCount,
})

await redis.quit()