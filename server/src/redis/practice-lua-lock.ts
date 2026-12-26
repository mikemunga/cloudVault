import { Redis} from  "ioredis";
import { randomUUID } from "node:crypto";


declare module "ioredis" {
    interface RedisCommander<Context> {
        releaseLock(key: string, ownerToken: string): Promise<number>
    }
}

const redis = new Redis("redis://127.0.0.1:6379");

redis.defineCommand("releaseLock", {
    numberOfKeys: 1,
    lua: `
    
    if(redis.call("GET", KEYS[1]) == ARGV[1]) then
    return redis.call("DEL", KEYS[1]) --Returs 1 (deleted safely)

    else
        return 0
    end
    `
})

const lockKey = "lock:job:repairs:42";
await redis.unlink(lockKey);
const workerAToken = randomUUID();
const acquiredA = await redis.set(lockKey, workerAToken, "EX", 2, "NX");

console.log({acquiredA, workerAToken});
await new Promise((resolve) => setTimeout(resolve, 2500));

const workerBToken = randomUUID();
const acquiredB = await redis.set(lockKey, workerBToken, "EX", 10 ,"NX");
console.log({acquiredB, workerBToken})

const releaseByA = await redis.releaseLock(lockKey, workerAToken)
const currentOwnerAfterA = await redis.get(lockKey)

const releaseByB = await redis.releaseLock(lockKey, workerBToken);
const currentOwnerAfterB = await redis.get(lockKey);

console.log({
    releaseByA,
    stillOwnedByB: currentOwnerAfterA === workerBToken,
    releaseByB,
    currentOwnerAfterB
});

await redis.quit()