import { logger } from "../packages/foundation/node/index.ts";
import { descriptors, compilePackage } from "./tooling/index.ts";

const all = await descriptors();

await Promise.all(all.map((item) => compilePackage(item, all)));
logger.info(all.length, "descriptors and public interface exports verified");
