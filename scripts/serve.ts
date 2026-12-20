import { logger } from "../packages/foundation/node/index.ts";
import { folder, localOrigins, localServices, startOrigins } from "./tooling/index.ts";

const services = await localServices(await folder("dist"));

await startOrigins(services.handlers);
logger.info(`CV available at ${localOrigins.site}`);
