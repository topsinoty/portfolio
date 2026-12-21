import { logger } from "@packages/core/node";
import { folder } from "~/boot/node";
import { localOrigins, localServices, startOrigins } from "@packages/site-worker/node";

const services = await localServices(await folder("dist"));

await startOrigins(services.handlers);
logger.info(`CV available at ${localOrigins.site}`);
