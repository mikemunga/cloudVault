//Redis Sorted Set (ZSET);
//Unique members + floating-point score: Like a SET, every member string inside a ZSET is unique-but each member carries a numeric score, and Redis Keeps all members continously sorted from lowest score to highest score O(log N) time.

//Every member in a ZSET must have a numeric score (ZADD key score number) and it can be either an integer (like 12 or Date.now())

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

//ZREVRANGE...WITHSCORES: read top 3 highest-scoring users from index 0 to 2 
//NB the stop index is inclusive (0, -1) only one
const topUser = await redis.zrevrange("leaderboard:uploads", 0,2, "WITHSCORES");

//Delayed job pattern : score = Unix timestamp (ms) when each job becomes due to run

const now = Date.now();
await redis.zadd(
    "queue:delayed:repairs",
    now -5000, "job:201", //due 5 seconds ago (ready now)
    now -1000, "job:202", //due i seconds ago (ready now)
    now + 60000, "job:202" //due 60 seconds in future
);
//zrangebyscore(key, min, max) inclusive
const dueJobs = await redis.zrangebyscore("queue:delayed:repairs", 0, now);

const claimedCount = await redis.zrem("queue:delayed:repairs", ...dueJobs);

console.log({
    updatedScore,
    topUser,
    dueJobs,
    claimedCount,
})

await redis.quit()

//RDB Vs AOF Persistance in Redis
//why Redis needs persistence at all: Redis serves every read and write from RAM for microsecond speed - if a container restarts or power drops without disk persistance, everything in RAM disapears

//1: RDB (Redis Database Backup - point-in-time binary snapshot)
//* How it works: Periodically forks a background child process (BGSAVE) that writes the entire dataset in RAM into one compact binary file(dump.rdb) using copy-on-write memory pages, so live reads and writes keep moving

//*Strengths: Tiny file size, ideal for off-server backups, and very fast restarts because Redis loads one compact binary image straight into RAM


//*Weaknes (data-loss window): Because snapshots only happen every few minuts (for example, 8after N writes in M seconds), a sudden crash loses every write made since the last completed snapshot

//2: AOF (Append-Only File - command-by-command write log):
//How it works: Appends every write command (SET, RPUSH, ZADD, HSET) to an append-only log (appendonlydir/ in Redis 7, which you enabled via --appendonly yes in compose.yaml). On restart, Redis replays those logged commands to rebuild RAM

//The 3 appendfsync durability modes:
//a: always: Flushes every single write to disk before replying-near-zero data loss, but slowest throghput

//b: everysec (default & production standard): Flushes the OS buffer to disk once per second-fast RAM-speed writes with at most~1 second of data at risk on a sudden power loss

//c: no: lets the OS decide when to flush-fastest, but larger data-los window on crash

//Automatic AOF rewrite (BGREWRITEAOF): If a counter is incremented 1,000,000 times, the log does not keep 1,000,000 lines forever-Redis periodically compacts the log in the background down to the minimal set of commands needed to recreate the current state

//3: Why production Redis enables both (RDB + AOF)
//* AOF: Protects recent writes (at most ~ 1 second lost), While RDB gives compact point-in-time backups-and in Redis 7's hybrid mode (aof-use-rdb-preamble yes), AOF rewrites even start with a fast binary RDB preamble followed by recent AOF commands
