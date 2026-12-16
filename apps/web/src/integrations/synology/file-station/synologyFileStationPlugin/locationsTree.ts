import { toItemIdentity, toTopMostItems } from "@oboku/shared"
import type { SynologyFileStationBrowseItem } from "@oboku/synology"
import type { UseMutation$Options } from "reactjrx"
import {
  itemIdTreeBrowsingMembers,
  toItemIdLocationNode,
} from "../../../plugins/common/itemIdLocationsTree"
import type { LocationsTreePlugin } from "../../../plugins/common/locationsTreePlugin"
import {
  readSynologyLocationItem,
  synologyLocationsTreeMembers,
} from "../../common/locationsTree"
import {
  type SynologyBrowseSession,
  useConnectSynology,
} from "../../common/useConnectSynology"
import { synologyFileStationSessionSource } from "./auth"
import {
  browseSynologyFileStation,
  getSynologyFileStationBrowseItem,
} from "./client"
import {
  loadSynologyFileStationFolder,
  toSynologyFileStationNodes,
} from "./tree"

/** The shared folders that the account sees. */
type SynologyFileStationBrowseSession = SynologyBrowseSession<
  SynologyFileStationBrowseItem[]
>

/**
 * Signs in to the NAS on each call, so that the tree never uses a session
 * that the NAS ended. Lists the shared folders.
 */
export const useConnectSynologyFileStation = (
  options?: Pick<UseMutation$Options<unknown>, "meta">,
) =>
  useConnectSynology({
    listRoots: browseSynologyFileStation,
    options,
    sessionSource: synologyFileStationSessionSource,
  })

/**
 * A library sync stores the path of each location, so the tree reads each one
 * from the NAS to show its type, or that the NAS no longer finds it. The tree
 * shows the locations themselves at the top. For Everything, it shows the
 * shared folders at the top, as the library holds them.
 */
export const synologyFileStationLocationsTree: LocationsTreePlugin<
  SynologyFileStationBrowseSession,
  string,
  SynologyFileStationBrowseItem
> = {
  browsing: {
    ...itemIdTreeBrowsingMembers,
    toPickerRoots: ({ roots }) => toSynologyFileStationNodes(roots),
    loadFolder: loadSynologyFileStationFolder,
  },
  ...synologyLocationsTreeMembers,
  readLocation: function readFileStationLocation(
    { httpClientApi, session },
    path,
  ) {
    return readSynologyLocationItem(
      getSynologyFileStationBrowseItem({ httpClientApi, path, session }),
    )
  },
  toTreeRoots: ({ roots }, locations, { everything }) =>
    everything
      ? toSynologyFileStationNodes(roots)
      : toTopMostItems(locations, ({ location }) => location).map(
          toItemIdLocationNode,
        ),
  directives: {
    toTarget: ({ connectorId }, filePath) =>
      toItemIdentity("synology-file-station", { connectorId, filePath }),
    toNodeIdOfTarget: ({ connectorId }, target) =>
      target.connectorId === connectorId ? target.filePath : undefined,
  },
}
