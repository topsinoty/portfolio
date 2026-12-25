import { displayServices } from "~/boot/drivers/display";
import { networkServices } from "~/boot/drivers/network";

export const browserServices = { ...displayServices, ...networkServices };
