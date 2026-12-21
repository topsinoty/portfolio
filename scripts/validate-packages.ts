import { logger } from "@packages/core/node";
import { descriptors, compilePackage } from "@packages/pkgm/node";

const all = await descriptors();

await Promise.all(all.map((item) => compilePackage(item, all)));
logger.info(all.length, "descriptors and public interface exports verified");
