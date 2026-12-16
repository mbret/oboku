import type { TreeNode } from "../../../common/FileTreeView"
import type {
  LocationsTreePlugin,
  LocationWithItem,
  TreeBrowsing,
} from "../../plugins/common/locationsTreePlugin"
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

/** The members of the tree browsing of every Synology source. */
export const synologyTreeBrowsingMembers: Pick<
  TreeBrowsing<unknown, string>,
  "type" | "toPickedLocation" | "toLocations"
> = {
  type: "tree",
  /** A library sync stores no type, so each location counts as a file. */
  toPickedLocation: (location) => ({ id: location, type: "file" }),
  toLocations: (picks) => picks.map((pick) => pick.id),
}

/** The item that `readItem` reads, or none when the NAS cannot read it. */
export const readSynologyLocationItem = <TItem>(readItem: Promise<TItem>) =>
  readItem.catch(function toNotFound(error: unknown) {
    if (!isSynologyItemNotReadableError(error)) throw error

    return undefined
  })

export const toSynologyLocationNode = ({
  location,
  item,
}: LocationWithItem<
  string,
  { name: string; type: TreeNode["type"] }
>): TreeNode =>
  item
    ? { id: location, label: item.name, type: item.type, children: [] }
    : {
        id: location,
        label: `Not found: ${location}`,
        type: "file",
        isNotFound: true,
        children: [],
      }
