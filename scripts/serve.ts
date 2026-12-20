import { logger } from "../packages/core/node/index.ts";
import { folder } from "../os/boot/node/index.ts";
import { localOrigins, localServices, startOrigins } from "../packages/site-worker/node/index.ts";

const services = await localServices(await folder("dist"));

await startOrigins(services.handlers);
logger.info(`CV available at ${localOrigins.site}`);
