import { logger } from "../packages/core/node/index.ts";
import { descriptors, compilePackage } from "../packages/pkgm/node/index.ts";

const all = await descriptors();

await Promise.all(all.map((item) => compilePackage(item, all)));
logger.info(all.length, "descriptors and public interface exports verified");
