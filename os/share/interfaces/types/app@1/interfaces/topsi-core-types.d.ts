/** @module Interface topsi:core/types@1.0.0 **/
/**
 * # Variants
 * 
 * ## `"directory"`
 * 
 * ## `"file"`
 */
export type Kind = "directory" | "file";
export interface DirectoryEntry {
  name: string,
  type: Kind,
  size: number,
}
export interface FileInfo {
  type: Kind,
  size: number,
}
