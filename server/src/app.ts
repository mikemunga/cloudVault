import { app } from "./server.js";
import { cleanupOrphanedUploads } from "./fileRoutes.js";
import { logger } from "./logger.js";

const port = process.env.PORT || 4000

app.listen(port, () => {
    console.log(`Server ready on http://localhost:${port}`);
    logger.info(`Server running on port ${port}`);

    void cleanupOrphanedUploads();

    setInterval(() => {
        void cleanupOrphanedUploads()
    }, 60 * 60 * 1000)
})