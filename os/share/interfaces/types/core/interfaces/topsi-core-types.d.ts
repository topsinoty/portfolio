/** @module Interface topsi:core/types@1.0.0 **/
/**
 * # Variants
 * 
 * ## `"hung"`
 * 
 * ## `"memory"`
 * 
 * ## `"crash"`
 */
export type Fault = "hung" | "memory" | "crash";
export interface WatchPolicy {
  interval: number,
  deadline: number,
  budget: number,
}
export interface Pulse {
  resident: number,
  heap?: number,
}
