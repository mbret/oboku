import type { I18n } from "@lingui/core"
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
 * The user browses the source in oboku's tree: the picker shows the tree of
 * the source, and a folder of either tree loads its children when opened.
 */
export type TreeBrowsing<Session, Location> = {
  type: "tree"
  toPickerRoots: (session: Session, options: { i18n: I18n }) => TreeNode[]
  /** Throws when the source cannot list the folder. */
  loadFolder: (session: Session, nodeId: string) => Promise<TreeNode[]>
  toPickedLocation: (location: Location) => PickedLocation
  toLocations: (picks: ReadonlyArray<PickedLocation>) => Location[]
}

/**
 * The user picks in the picker of the source, for a source that gives oboku
 * only the items that the user picks. A library sync then covers only its
 * locations, so the tree shows them all and no folder loads children.
 */
export type SourcePickerBrowsing<Session, Location> = {
  type: "source-picker"
  /** The locations that the user picks. Rejects with a `CancelError` when the user cancels. */
  pick: (session: Session) => Promise<Location[]>
  /**
   * Asks the user to pick again the locations that the source does not find,
   * since the source may no longer give them to oboku. Rejects with a
   * `CancelError` when the user cancels.
   */
  grantAccess: (
    session: Session,
    locations: ReadonlyArray<Location>,
  ) => Promise<void>
}

/**
 * What a source plugin gives the locations tree of its library sync form:
 * how the user browses the source, how to read a stored location, and how
 * locations and directive targets map to tree nodes.
 * `LibrarySyncLocations` does the rest.
 */
export type LocationsTreePlugin<Session, Location, Item> = {
  browsing:
    | TreeBrowsing<Session, Location>
    | SourcePickerBrowsing<Session, Location>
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
    options: { everything: boolean; i18n: I18n },
  ) => TreeNode[]
  toNodeId: (location: Location) => string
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
  /**
   * Whether a later read may succeed, such as after a rate limit, so the tree
   * reads the location again. Without it, the tree reads each location once.
   */
  isTemporaryError?: (error: unknown) => boolean
  /** Whether the source ended the session, so the form must connect again. */
  isSessionError?: (error: unknown) => boolean
  /** The error to show for a failure of the source, as `errorToMessage` reads it. */
  toUserError: (error: unknown) => unknown
}
