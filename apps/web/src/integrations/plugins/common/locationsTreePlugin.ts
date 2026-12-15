import type { ItemIdentity } from "@oboku/shared"
import type { TreeNode } from "../../../common/FileTreeView"
import type { LocationsTreeViewDirectives } from "./LocationsTreeView"
import type { PickedLocation } from "./PickLocationsDialog"

/** A stored location, with its item when the source found it. */
export type LocationWithItem<Location, Item> = {
  location: Location
  item: Item | undefined
}

/**
 * What a source plugin gives the locations tree of its library sync form:
 * how to browse the source once connected, how to read a stored location, and
 * how locations and directive targets map to tree nodes.
 * `LibrarySyncLocations` does the rest.
 */
export type LocationsTreePlugin<Session, Location, Item> = {
  toPickerRoots: (session: Session) => TreeNode[]
  /** Throws when the source cannot list the folder. */
  loadFolder: (session: Session, nodeId: string) => Promise<TreeNode[]>
  /**
   * Reads what the tree shows for a location, or `undefined` when the source
   * does not find it. A source that stores all it shows makes no request,
   * and each location is its own item.
   */
  readLocation: (
    session: Session,
    location: Location,
  ) => Promise<Item | undefined>
  toTreeRoots: (
    session: Session,
    locations: ReadonlyArray<LocationWithItem<Location, Item>>,
    options: { everything: boolean },
  ) => TreeNode[]
  toNodeId: (location: Location) => string
  toPickedLocation: (location: Location) => PickedLocation
  toLocations: (picks: ReadonlyArray<PickedLocation>) => Location[]
  /** Without it, the tree sets no directives. */
  directives?: {
    toTarget: (session: Session, nodeId: string) => ItemIdentity | undefined
    /**
     * The node of the item that a stored directive targets, when the item is
     * in the source of the session and its directives count.
     */
    toNodeIdOfTarget: (
      session: Session,
      target: ItemIdentity,
    ) => string | undefined
    toLooseKey?: LocationsTreeViewDirectives["toLooseKey"]
  }
  /** Whether the source ended the session, so the form must connect again. */
  isSessionError?: (error: unknown) => boolean
  /** The error to show for a failure of the source, as `errorToMessage` reads it. */
  toUserError: (error: unknown) => unknown
}
