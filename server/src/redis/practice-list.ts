// Step 1 of LIST: Push items onto a queue (rpush) and read them (lrange)
//A Redis LIST is an ordered sequence of strings with fast o(1) push pop at noth ends (left = head, right=tail). This is theexact structure BullMQ uses for its waiting and active job lists
//FIFO queue (RPUSH + LPOP): Pushing new jobs onto the right (RPUSH, tail) and popping from the left(LPOP, head) processes jobs in strict mode first-in, first-out oreder in O(1) time

//WHy polling LPOP in a loop wastes CPU: If the queue is empty, LPOP returns NULL immedistely-forcing a worker loop to hammer Redis thousands of times per second asking "anything yet?".

//Blocking pop (BLPOP): BLPOP parks the worker connection queitly until a new job arrives (or a tmeout expires, i.e 5 seconds), waking uo the instant (because BLPOP pauses the connection while waiting, real apps use a separate Redis connection for blocking workers rather than sharing their main command socket)

// RPUSH adds an item with zero CPU spin
//LLEN (check queue depth): Returns the current list length
//LPOP(non-blocking pop from head)
import { Redis } from "ioredis";
const redis = new Redis("redis://127.0.0.1:6379");
await redis.unlink("shop:42:queue:repairs");
const length = await redis.rpush("shop:42:queue:repairs", "job:101", "job:102", "job:103");
//rpush returns the length of the list
const items = await redis.lrange("shop:42:queue:repairs", 0, -1);
//lrange(key, 0, -1) Reads elemnts from index 0 to -1 last avoid this in large lists in production
const queueLength = await redis.llen("shop:42:queue:repairs")
const firstJob = await redis.lpop("shop:42:queue:repairs");

const arrivedJob = await redis.blpop("shop:42:queue:repairs", 2)
// 2 is the timeout that seconds that Redis will wait for new item before giving up and return null passing 0 waits idefinitely with no tiemout until a job arrives real workers pass a finite timeout like 2-5 seconds so idle connections dont silently get dropped by firewalls
console.log(firstJob)
console.log(queueLength)
console.log({length, items})
console.log(arrivedJob)

await redis.quit()

