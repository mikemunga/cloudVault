import { Redis } from "ioredis";
import { rateLimit } from "express-rate-limit";
import {RedisStore} from "rate-limit-redis";

if(!process.env.REDIS_URL) {
    throw new Error("Missing Redis_url")
}
//new Redis(url, {..})....Persistant socket (ioredis): unlike HTTP requests that open and close on every call, ioredis opens a long-lived TCP connection encripted with TLS because your URL starts with rediss:// to upstash and keeps it warm so every rate-limit checks takes only a single fast round-trip
//maxRetriesPerRequest: if a brief blip happens, ioredis retries failed command up to 3 times before throeing an error instead of hanging the HTTP req forever

//RedisStore from "rate-limit-redis" is the storage adapter that tells express-rate limit to save and increament rate-limit counters inside upstash instad of keeeping in Node.js server's ram

//with redis store every req sends a command through your makeStore(prefix) helper (sendCommand: (command, ...args) => redis.call(command, ...args)) so redis tracks the exact hit count and TTL expiration timer(15minutes) centrally

//why makesTore(prefix) wraps Redistore: passing a unique prefix like "rl: auth" vs "rl:api" gives each limiter its own key namespace in redis so login limits and general API limits never overwrite each other 
//makestore("rl:auth") creates a cache for that specific key
export const redis = new Redis(process.env.REDIS_URL, {
 maxRetriesPerRequest: 3
});

redis.on("connect", () => {
    console.log("connected to Upstash Redis")
});

redis.on("error", (error)=> {
    console.log("Reddis connection error:", error.message)
})


const makeStore = (prefix: string) =>
    new RedisStore({
        sendCommand: (...args: string[]) =>
            redis.call(args[0]!, ...args.slice(1)) as Promise<any>,
        prefix,
    });

export const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, 
    limit: 100,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    store: makeStore("rl:auth:"),
    message: { error: "Too many attempts. Please try again in 15 minutes." },
});

export const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, 
    limit: 100, 
    standardHeaders: "draft-8",
    legacyHeaders: false,
    store: makeStore("rl:api:"),
    message: { error: "Too many requests. Please slow down." },
});