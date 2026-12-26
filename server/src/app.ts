import { app } from "./server.js";
import { logger } from "./logger.js";
import { startFileWorker } from "./fileworker.js";
import { fileQueue } from "./fileQueue.js";
import { pool } from "./db.js";
import { redis} from "./rateLimit.js"

const port = process.env.PORT || 4000;
const fileworker = startFileWorker();

const server =app.listen(port, () => {
    console.log(`Server ready on http://localhost:${port}`);
    logger.info(`Server running on port ${port}`);

});

const shutdown = async (signal: string) => {
    logger.info({ signal}, "Shutting down server and BullMQ worker...");
    server.close();
    await fileworker.close();
    await redis.quit();
    await pool.end();
    await fileQueue.close()
    process.exit(0)
}

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"))