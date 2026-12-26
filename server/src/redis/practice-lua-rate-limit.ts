// 1: Why Redis Needs Lua (EVAL /EVALSHA / defineCommand)
//* Single commands are atomic; multi-step Node logic is not: When Node sends redis.incr(key) followed by redis.expire(key, 60), those are two separate network round-trips. If node crashes or another client jumps in between them you get a key without TTL or a race condition

//True multi-step atomicity: Redis embeds a lightweght Lua engine right inside its single-threaded event loop. When a Lua script runs, Zero other commands from any client can execute until the entire Lua script finishes-turning multiple reads, math checks, and writes into one indivisible step

//2: The Only Lua Syntax You Need for Redis
//You dont need the entire Lua language - just these 6 building blocks;
//a: based arrays (KEYS and ARGV): Unlike js (0-based), Lua arrays start at inde 1.
//KEYS[1], keys[2]: Always pass Redis key names here (required so Redis knows which keys the script touches)
//ARGV[1], ARGV[2]: Pass plain values here (TTLs, rate liits, timestamps, owner tokens)

//* Local variables ( local ): Always declare variables with local (e.g., local current = ...)-Redis blocks accidental global variables inside scripts
//* Type conversion (tonumber / tostring): Redis replies inside Lua arrive as strings (or false if a key doesn't exist), so wrap numbers in tonumber(ARGV[1]) before doing < or > math.
//* Coniditions (if ... then ... elseif ... else ... end): Uses ~= for "not equal" instead of !==, == for equal, and closes every block with end.

//Calling Redis (redis.call vs redis.pcall):
//redis.call("INCR", KEYS[1]): Runs a Redis caommand and immediately aborts the script if Redis returns an error
//redis.pcall(...): Catches the error as a Lua table so your script can inspect it instead of crashing

//Returning values: return sends numbers, strings, or Lua tables ({allowed, remaining}) straight back to Node (ioredis);

//3: How ioredis Runs Lua WIthout Re-sending the Script Every Time (EVALSHA)
//Sending the ful Lua source string on every request wastes and bandwidth
//When you register s script with redis.defineCommand("reateLimit", {numberOfKeys: 1, lua: "..."}), ioredis hashes the script (SHA1), tries EVALSHA first so Redis runs the pre-compiled cached version from RAM, and automatically falls back to EVAL only if Redis hasn't cached that hash yet

//The Golden Rule of Redis Lua
//Keep scripts short and O(1)/O(log N): Because the entire Redis server paise while a Lua script runs, never loop over thousands of keys or run KEYS * inside Lua

//redis.defineCommand is ioredis's helper that registers a Lua script as a reusable method directly on your redis Client (so you can call redis.rateLimit(..)) just like redis.get

//How redis.defineCommand Works under the hood
//a: Registers your script once at startup: You give it a method name ("rateLimit"), tell it homay argumenst are Redis (numberOfKeys: 1), and pass your Lua code string inside lua: \..``
//b: Uses Redis's built-in Lua engine (EVALSHA): Redis already has a Lua built inside the server. When you call redis.rateLimit(limitKey, 5, 10), ioredis sends the script's SHA1 fingerprint (EVALSHA) so REdis runs your grouped redis.call(...) commands auto from cache without re-uploading the text evey time
//When you just want the direct result of a single Redis command ie SET ...NX, which returns "OK" or "null" in Node, (return redis.call("SET",...))

//when you want multiple steps or checks and want a specific piece of data back like {allowed, current, ttl} or a fetched string, you store results in local variables, run your if / then / else logic, and return that exact value or {...} array at the end and jumps down
//end closes the if block

import { Redis } from "ioredis";
//extend Typescript type so red.rateLimit(...) has full autocomplete

declare module "ioredis" {
    interface RedisCommander<Context> {
        rateLimit(
            key: string,
            maxRequest: number,
            windowSeconds: number
        ): Promise<[number, number, number]>;
    }
};

const redis = new Redis("redis://127.0.0.1:6379");

redis.defineCommand("rateLimit", {
    numberOfKeys: 1,
    lua: `
    local current = redis.call("INCR", KEYS[1])

    --when INCR returns 1, means this is the very first request
    --the key didnt exist so we created it on INCR

    if current == 1 then
    --set its "EXPIRE" time
    redis.call("EXPIRE", KEYS[1], tonumber(ARGV[2]))
    end

    local max_requests = tonumber(ARGV[1])
    local ttl = redis.call("TTL", KEYS[1])

    if current > max_requests then
    return {0, current, ttl}
    end

    return {1, current, ttl}
    `
})

const limitKey = "ratelimit:user:1:uploads";
await redis.unlink(limitKey);

const response = await Promise.all(
    Array.from({length: 8}, (_, index) =>
    redis.rateLimit(limitKey, 5, 10).then(([allowed, count, ttl]) => ({
        requestNumber: index + 1,
        allowed: allowed === 1,
        count,
        ttl
    }))
    )
)

redis.defineCommand("useFourKeys", {
  numberOfKeys: 4,
  lua: `
    -- Read all 4 keys passed from outside
    local k1 = KEYS[1]
    local k2 = KEYS[2]
    local k3 = KEYS[3]
    local k4 = KEYS[4]

    -- Any 5th argument lands in ARGV[1]
    local value = ARGV[1]

    redis.call("SET", k1, value)
    redis.call("SET", k2, value)
    redis.call("SET", k3, value)
    redis.call("SET", k4, value)
    return "OK"
  `,
});

// First 4 arguments -> KEYS[1..4]; 5th argument -> ARGV[1]
//await redis.useFourKeys("key:1", "key:2", "key:3", "key:4", "hello");


console.table(response)
await redis.quit();