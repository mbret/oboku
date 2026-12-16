import type { LocationsTreePlugin } from "../../plugins/common/locationsTreePlugin"
import {
  isSynologyItemNotReadableError,
  isSynologySessionError,
  toSynologyUserError,
} from "./errors"

/**
 * The members of the locations tree of every Synology source. A location is
 * the node id of its item.
 */
export const synologyLocationsTreeMembers: Pick<
  LocationsTreePlugin<unknown, string, unknown>,
  "toNodeId" | "isSessionError" | "toUserError"
> = {
  toNodeId: (location) => location,
  isSessionError: isSynologySessionError,
  toUserError: toSynologyUserError,
}

/** The item that `readItem` reads, or none when the NAS cannot read it. */
export const readSynologyLocationItem = <TItem>(readItem: Promise<TItem>) =>
  readItem.catch(function toNotFound(error: unknown) {
    if (!isSynologyItemNotReadableError(error)) throw error

    return undefined
  })
