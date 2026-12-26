//Redis SET (SADD, SISMEMBER, SREM, SMEMBERS);
//Unordered collection of unique strings: Unlik a LIST (which keeps insertion order and allows duplicate), Redis SET ignores duplicates, a Redis Et ignores duplicate inserts automatically and stores no order
//Core O(1) operations:

//SADD key number ...: Addss one or more members: returns how many new members were actually added (0 if already present)
//SISMEMBER key member: Checks whether a member exists (1 = yes, 0 =no) in constant O(1) time regardless set size.

//SREM key member ... : Removes one or more members; returns how many were actually removed

//SCARD key: Counts total members in O(1) time (use this instead of SMEMBERS when you only need the count)

//SMEMBERS key: Returns all memberes at once-great for small sets (like a user's roles active tags), avoid on huge sets in production (SCAN streams in butches instead)

import { Redis } from "ioredis";
const redis = new Redis("redis://127.0.0.1:6379");
await redis.unlink("user:1:roles");

const addedCount = await redis.sadd("user:1:roles", "viewer", "editor", "editor");

const isEditor = await redis.sismember("user:1:roles", "editor");
const isAdmin =  await redis.sismember("user:1:roles", "admin");

const totalRoles = await redis.scard("user:1:roles")
//all members safe for small sets

const remocedCount = await redis.srem("user:1:roles", "viewer");
const rolesBeforeRemove = await redis.smembers("user:1:roles");

console.log({
    addedCount, isEditor, isAdmin, totalRoles, remocedCount, rolesBeforeRemove
})
await redis.quit();