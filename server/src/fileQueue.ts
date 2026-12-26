import { Queue } from "bullmq";
import { Redis } from "ioredis";

if(!process.env.REDIS_URL) {
    throw new Error("Missing REDIS_URL")
};

export const FILE_QUEUE_NAME = "cloudvault-files";

export interface OrphanCleanupPayload {
    fileId: string,
    s3Key: string
};

//Separate ioredis factory with maxRetriesPerRequest: null (required fro BullMQ workers)
//Automatically supports both local redis://and Upstash TLS redis://Urls

export function createBullRedisConnection() {
    return new Redis(process.env.REDIS_URL!, {
        maxRetriesPerRequest: null
    });
}

export const fileQueue = new Queue<OrphanCleanupPayload>(FILE_QUEUE_NAME, {
    connection: createBullRedisConnection(),
    defaultJobOptions: {
        attempts: 3,
        backoff: {
            type: "exponential",
            delay: 2000,
        },
        removeOnComplete: 100,
        removeOnFail: 200
    }
})

export async function scheduleOrphanCleanup(fileId: string, s3Key: string) {
    await fileQueue.add(
        "cleanup-orphan",
        {fileId, s3Key},
        {
            jobId: `cleanup-${fileId}`,
            delay: 60 * 60 * 1000,
        }
    );
}