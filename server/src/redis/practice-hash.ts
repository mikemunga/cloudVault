//STEP 1 of HASH..Save a flat object with HSET
//A HASH stores multiple field-<value pairs under one single Redis key-just like a flat Javascript object (and the exact structure BullMQ uses to store each job's data, status, and retry count). Unlike storing JSON.stringify(...) inside a STRNG, a HASH lets you read or update one single field later without rewriting the whole object
import { Redis } from "ioredis";
const redis = new Redis("redis://127.0.0.1:6379");

async function hset1() {

const added = await redis.hset("shop:42:job:109", {
    customer: "Amina",
    mode: "Redmi Note 13",
    status: "in_repair",
    deposit: 1500,
})
console.log(added);//4 hset returns an integer counting how many brand-new fields were added inside that hash
redis.quit()
};

//STEP 2 of HAHS: Read one field (HGET) and all fields (HGETALL)
//only call lowercase methods on redis and keep uppercase only in terminal

async function hset() {

const status = await redis.hget("shop:42:job:109", "status");
const job = await redis.HGETALL("shop:42:job:109")
console.log(status);
console.log(job);
await redis.quit()
}

//step 3 of HASH: Update one field (hset) & increament a numeric field (hincrby)

async function hash4(){
const newFields = await redis.hset("shop:42:job:109", "status", "ready_for_pickup");
const updatedDeposit = await redis.hincrby("shop:42:job:109", "deposit", 500);
const job = await redis.hgetall("shop:42:job:109")
console.log({newFields, updatedDeposit, job});
await redis.quit()
}

//Step 4 of HASH: Remove one field (hdel) clean up (unlink)..to remove a single field from inside the hash without deleting the whole key use hdel(key, field) whereas unlink(key) deletes the entire hash key

const removedFiles = await redis.hdel("shop:42:job:109", "mode");
const job = await redis.hgetall("shop:42:job:109");
console.log({removedFiles, job});
await redis.quit()