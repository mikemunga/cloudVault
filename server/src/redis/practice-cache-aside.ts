//1: Clear Roles (Source of Truth vs. Cache)
//PostgreSQL = Source of Truth: Holds all permanent, relational records (user, files) with ACID transactions, constraints and foreign keys

//Redis: Disposal speed Layer: Holds Temporary copies of hot reads in RAM so separated API req finish in under 1 ms instead of querying PostgreSQL every time. If your app ever restarts or flushes, your app still works using PostrgreSQL

//2: Cache-Aside Read Flow
//1: Check Redis First (redis.get(key))
//i: Cache Hit: Redis returns the saved JSON string immediately - PostgreSQL is never touched
//ii: Cache Miss: Redis returns null.

//2:Read PostgreSQL on a miss: Query PostgreSQL for the fresh rows

//3: Store in Redis with TTL (redis.set(key, json "EX", 60)) always set an expiry timer (TTL). Even if a bug or network blip ever skips cache deletion, the cached copy automatically expires after 60 seconds instead o staying stale forever

//3 Post-Commit Invalidation (Why Order Matters)..
//When data changes (ISERT, UPDATE, or DELETE), never delete the Redis Key before PostgreSQL finishes COMMIT:
//* The Race Condition if you Delete Early:
//1: Request A delets cache:user:!:files while its SQL transavtion is stll open

//2: Before Request A runs COMMIT, Request B arrives, sees a cache miss in Redis, reads the old uncommited state from PostgreSQL, and saves that stale data back in Redis

//3: Request A runs COMMIT-leaving Redis stuck with stale data until the TTL expires

//The Safe Order: Run BEGIN->write to PostgreSQL-.run COMMIT->only then run redis.unlink(key) or(redis.del(key))

//4: DEL vs UNLINK
//DEL: Removes the key and frees its memory immediately on Redis's main thread(fine for tiny strings)
//UNLINK: Removes the key name from lookup table immediately (O(1)), then frees large memory payloads in background thread so redis never pauses other requests

import { Pool} from "pg";
import { Redis} from "ioredis";

const pgPool = new Pool({
    connectionString: "postgres://postgres:localdevpassword@127.0.0.1:55432/cloudvault"
});

const redis = new Redis("redis://127.0.0.1:6379");

async function getUserPendingFiles(userEmail: string) {
    const cacheKey = `cache:user:${userEmail}:files:PENDING`;

    const cached = await redis.get(cacheKey);

    if(cached) {
        return {source: "REDIS_CACHE" , files: JSON.parse(cached)}
    };

    const { rows } = await pgPool.query(
        `SELECT f.id, f.original_name, f.status
        from files f
        JOIN users u ON u.id = f.user_id
        WHERE u.email =$1 AND f.status = 'PENDING'
        ORDER BY f.created_at DESC
        LIMIT 3
        `,
        [ userEmail]
    )

    await redis.set(cacheKey,JSON.stringify(rows), "EX", 60);
    return {source: "POSTGRES_CACHE_MIS", files: rows}
}


async function createPendingFile(userEmail: string, originalNmae: string) {
    //get one connection for the transaction
    const client = await pgPool.connect();
    const cacheKey = `cache:user:${userEmail}:files:PENDING`;

    try {
        await client.query("BEGIN");
        const userRes= await client.query('SELECT id FROM users WHERE email = $1',
            [userEmail]
        );

        const userId = userRes.rows[0].id

        const insertRes = await client.query(
            `INSERT INTO files (user_id, original_name, size_bytes, status)
            VALUES($1, $2, $3, 'PENDING')
            RETURNING id, original_name, status
            `,
            [userId, originalNmae, 2048]
        );

        await client.query('COMMIT');

        await redis.unlink(cacheKey);

        return insertRes.rows[0]
    } catch (err) {
        await client.query('ROLLBACK');
        throw err
    } finally {
        client.release()
    }
}

const email = "user_1@cloudvault.local";
await redis.unlink(`cache:user:${email}:files:PENDING`);

// Run 1: Cache miss -> reads PostgreSQL and warms Redis

//console.log("1st read:", await getUserPendingFiles(email));

// Run 2: Cache hit -> reads straight from Redis without hitting PostgreSQL

//console.log("2nd read:", await getUserPendingFiles(email));

// Write new file -> commits in PostgreSQL -> invalidates Redis key

//const created = await createPendingFile(email, "contract_final_v2.pdf");
//console.log("Inserted:", created);

// Run 3: Cache miss again -> fetches fresh list including contract_final_v2.pdf


//console.log("3rd read after invalidation:", await getUserPendingFiles(email));

//await redis.quit();
//await pgPool.end();

//Cache Stampede(Thundering Herd)Protection
//Imagine 5000 concurrent users request the exact same popular key at the exact millisecond its 60s TTL expires (or right after redis.unlink deletes it). All 500 requets see redis.get(key) === null at once and fire 500 identical expensive SQL queries into PostgreSQL simultaneously-spiking CPU and conection pool exhaustion

//How a Short Distributed Mutex (SET ... EX 5 NX) stops it:
//on cache miss, each request tries to acquire a short lock key (lock: cache:user:..) using redis.set(lockey, "1", "EX", 5 "NX")
//The winner ("OK"): Queries PostgreSQL once, populates the cache key, and deletes the lock key (redis.del(lockey))
//The 499 waiters ( null ): Sleep briefly (e.g 30-50 ms) and retry redis.get (cachekey) - redaing the freshly populated cache from Redis instead of slamming PostgreSQL

//WHat the lock actually is: just a normal string key in Redis named lock:cache:... with a value like "1" and a short 5-second auto expiry ("EX", 5)
//How 20 silmultaneous request race for it
//1: All 20 requests call redis.set("lock:cache"...", "1", "EX", 5, "NX") at the same instant
//2: Because Redis runs commands one by one on a single thread, ony 1 request gets "OK" that request is the "winner" allowed to query PostgreSQL
//3: The other 19 requests get null-they do not enter a Redis list/queue they simple pause in Node (await new Pronise (r => setTimeout(r, 40))) for ~40 milliseconds and check redis.get(cacheKey) again once the winner finishes saving the result into Redis

//WHy "EX" , 5 is mandatory: If the 1 winning Node process crashes midway through querying PostgreSQL before calling redis.del(lockey), the 5-second TTL automatically deletes the lock so the other requests never get stuck in waiting forever
//NB lock: is just a plain naming prefix you invent for a regular redis string key

//count how many times PostgreSQL is actually queried across 20 silmutaneous calls

let postgresQueryCount = 0;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function getPendingFilesSafe(userEmail : string) {
    const cacheKey = `cache:user:${userEmail}:files:PENDING`;
    const lockKey = `lock:${cacheKey}`;

    for (let attempt = 1; attempt <=25 ; attempt++) {
        const cached = await redis.get(cacheKey);

        if(cached) {
           return {source: "REDIS_CACHE_HIT", files:JSON.parse(cached)}  
        }

        const gotLock = await redis.set(lockKey, "1", "EX", 5, "NX");

        if(gotLock === "OK") {
            try {
                const doubleCheck = await redis.get(cacheKey)
                if(doubleCheck) {
                    return {source: "REDIS_CACHE_HIT", files: JSON.parse(doubleCheck)}
                }
              postgresQueryCount++;
              const { rows } = await pgPool.query(
                `SELECT f.id, f.original_name, f.status
                FROM files f
                JOIN users u ON u.id = f.user_id
                WHERE u.email = $1 AND f.status = 'PENDING'
                ORDER BY f.created_at DESC
                LIMIT 3
                `,
                [userEmail]
              );

              await redis.set(cacheKey, JSON.stringify(rows), "EX", 60);

              return {source: "POSTGRES_WINNER", files: rows}
            } finally {
                await redis.unlink(lockKey)
            }
        }
        //missed lock sleep
        await sleep(40)
    }
     postgresQueryCount++;
  const { rows } = await pgPool.query(
    `SELECT f.id, f.original_name, f.status
     FROM files f
     JOIN users u ON u.id = f.user_id
     WHERE u.email = $1 AND f.status = 'PENDING'
     ORDER BY f.created_at DESC
     LIMIT 3`,
    [userEmail]
  );
  return { source: "POSTGRES_FALLBACK", files: rows };

}

const email1 = "user_1@cloudvault.local";
await redis.unlink(`cache:user:${email1}:files:PENDING`, `lock:cache:user:${email}:files:PENDING`);

// Fire 20 simultaneous requests at the exact same instant
const results = await Promise.all(
  Array.from({ length: 20 }, () => getPendingFilesSafe(email))
);

const winners = results.filter((r) => r.source === "POSTGRES_WINNER").length;
const cacheHits = results.filter((r) => r.source === "REDIS_CACHE_HIT").length;

console.log({
  totalConcurrentRequests: results.length,
  postgresQueryCount,
  winners,
  cacheHits,
});

await redis.quit();
await pgPool.end();