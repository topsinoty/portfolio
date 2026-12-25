/** @module Interface topsi:core/types@1.0.0 **/
export type Profiles = ProfilesAll | ProfilesOnly;
export interface ProfilesAll {
  tag: 'all',
}
export interface ProfilesOnly {
  tag: 'only',
  val: Array<string>,
}
