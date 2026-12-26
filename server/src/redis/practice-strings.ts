import { Redis } from 'ioredis';
//Redis from 'ioredis' Brings the Redis client class (the connector library inside node_modules)
//new Redis(...): Creates one client instance and opens a TCP connection using the URL strin('redis://127.0.0.1:6379)
//How it reaches Docker: Your app talks to 127.0.0:6379 on windows, and docker's port mapping (-p 127.0.0.1:6379:6379) forwards that traffic straight into port 6379 of your redis-dv=ev container

//every command follows..COMMAND key value [oprional flags..]

//"shop:42:status" (the key): Colon separated name pointing to this entry in RAM "awaiting_screan"(the value): Stored as a STRING (Redis stores plain strings; numbers like 1500 are alos stored as string bytes)
//reply: Redis sends back "OK" when the write succeeds
//await redis.quit():Closes the open TCP socket cleanly so Node exits back to your PowerShell prompt instead of hanging

//NB redis has no tables or folders-every key lives inside one flat dictionary-so colons (:) act as a naming covetion that grups related keys together(object-type:id:field) like folders

const redis = new Redis()

async function set1() {

   const reply = await redis.set('shop:42:status', 'awaiting_screen');
  
const value = await redis.get('shop:42:status');
console.log(value)
await redis.quit()

}

async function text2 () {
    

await redis.set("shop:42:status", "in_repair", "EX", 60);
//ttl total time left before redis deletes the key auto
//positive number (e.g., 60 0r 59): Seconds left
//*-1: The key exists in RAM with no expiration attached
//*-2: The key does not exist(either never created, deleted, or expired)
const secondLeft = await redis.ttl("shop:42:status");
console.log(secondLeft)
await redis.quit()
}

// "NX" tells Redis to write the key only if it is missing-just like PostgreSQL's INSERT..ON CONFLICT DO NOTHING. Calling it twice in a row with same key lets the first request win and blocks the duplcate


const first = await redis.set("shop:42:idem:mpesa:UKL84920AB", "1",  "EX", 30, "NX");
const second = await redis.set("shop:42:idem:mpesa:UKL84920AB", "1", "EX", 30, "NX");
console.log({first, second});

//first 'OK' second 'null' because the key was already there
await redis.quit()


//Add atomic counters (INCR and INCRBY)
//even though Redis stores values STRING byts , INCR parses an interger string, adds 1, saves it back, and returns the new number in one single atomic step on the main thread (and INCRBY adds any integer you pass, positive or negative)

async function test4() {
const firstJob = await redis.incr("shop:42:jobs:2026-12-21");
const afterBatch = await redis.incrby("shop:42:jobs:2026-12-21", 4)
console.log({firstJob, afterBatch})
//{firtsJob:1, afterBatch: 8}
await redis.quit()
}

//test4()

//Delete keys with UNLINK (finishing STRING)...removes one or more keys immediately from the ksyspace and frees their memory on a background (unlike DEL, which frees memory synchronously on the main thread and can stall Redis on huge keys);

async function test5() {
const removed = await redis.unlink("shop:42:jobs:2026-12-21","shop:42:idem:mpesa:UKL84920AB");
//removed returns how many of the listed keys actually existed and got removed
console.log(removed);
await redis.quit()
}

