import { logger } from "../packages/foundation/node/index.ts";
import { createSiteWorker } from "../packages/site-worker/src/index.ts";
import { filesStore, folder, localOrigins, startOrigins } from "./tooling/index.ts";

const site = createSiteWorker(filesStore(await folder("dist")), localOrigins);

await startOrigins({ site: site.fetch });
logger.info(`CV available at ${localOrigins.site}`);
