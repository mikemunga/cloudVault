import { Worker, UnrecoverableError } from "bullmq";
import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import { s3Client } from "./s3Client.js";
import { pool } from "./db.js";
import {logger} from "./logger.js";

import  {
    type OrphanCleanupPayload,
    FILE_QUEUE_NAME,
    createBullRedisConnection,
} from "./fileQueue.js";

const bucket = process.env.SUPABASE_S3_BUCKET;

export function startFileWorker () {
    const worker = new Worker<OrphanCleanupPayload>(
        FILE_QUEUE_NAME,
        async (job) => {
            if(job.name === 'cleanup-orphan') {
                const {fileId, s3Key} = job.data;

                if(!fileId || !s3Key) {
                    throw new UnrecoverableError("Invalid orphan job payload")
                }
                const existing = await pool.query<{status: string}>(
                    `SELECT status FROM uploaded_files WHERE id = $1`,
                    [fileId]
                );

                if( existing.rowCount === 0 || existing.rows[0]?.status !== "PENDING") {
                    return {
                        fileId,
                        action: "skipped",
                        status: existing.rows[0]?.status ?? "DELETED"
                    };
                }

                await s3Client.send(
                    new DeleteObjectCommand({
                        Bucket: bucket,
                        Key: s3Key
                    })
                );

                await pool.query(
                    `DELETE FROM uploaded_files WHERE id = $1 AND status = 'PENDING`,
                    [fileId]
                )
              logger.info({fileId, s3Key}, "Cleaned up abandoned PENDING upoad")
            }
            return { ignored: job.name}
        },
        {
            connection: createBullRedisConnection(),
            concurrency: 5,
        }
    );

    worker.on("failed", (job, error) => {
        const maxAttempts = job?.opts.attempts ?? 1;
        const isFinalFailure = (job?.attemptsMade ?? 0) >= maxAttempts;

        logger.error(
            {
                jobId: job?.id,
                jobNAme: job?.name,
                attempt: job?.attemptsMade,
                maxAttempts,
                isFinalFailure,
                err: error.message,
            },
            "BullMq file worker failed"
        )
    });

    worker.on("error", (err) => {
        logger.error({err: err.message}, "BullMQ file worker connection error")
    });

    return worker
}