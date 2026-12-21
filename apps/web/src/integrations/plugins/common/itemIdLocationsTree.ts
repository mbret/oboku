import { t } from "@lingui/core/macro"
import type { TreeNode } from "../../../common/FileTreeView"
import type { LocationWithItem, TreeBrowsing } from "./locationsTreePlugin"

/**
 * The members of the tree browsing of a source whose library sync stores the
 * node id of each location. A library sync stores no type, so each location
 * counts as a file.
 */
export const itemIdTreeBrowsingMembers: Pick<
  TreeBrowsing<unknown, string>,
  "type" | "toPickedLocation" | "toLocations"
> = {
  type: "tree",
  toPickedLocation: (location) => ({ id: location, type: "file" }),
  toLocations: (picks) => picks.map((pick) => pick.id),
}

export const toItemIdLocationNode = ({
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
        label: t`Not found: ${location}`,
        type: "file",
        isNotFound: true,
        children: [],
      }
