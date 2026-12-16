import {
  type KoofrLibrarySyncLocation,
  toKoofrLooseLocationKey,
  toTopMostKoofrLocations,
} from "@oboku/shared"
import type { LocationsTreePlugin } from "../../plugins/common/locationsTreePlugin"
import {
  isKoofrDirectiveInEffect,
  toKoofrLocation,
  toKoofrLocationOfTarget,
  toKoofrNodeId,
  toKoofrTarget,
  toLocationsTreeNodes,
  toPlaceNodes,
} from "./browse"
import { type KoofrSession, listKoofrFolder } from "./connect"
import { toKoofrUserError } from "./errors"

export const koofrLocationsTree: LocationsTreePlugin<
  KoofrSession,
  KoofrLibrarySyncLocation,
  KoofrLibrarySyncLocation
> = {
  browsing: {
    type: "tree",
    toPickerRoots: (session) => toPlaceNodes(session.places),
    loadFolder: (session, nodeId) =>
      listKoofrFolder(session.credentials, nodeId),
    toPickedLocation: (location) => ({
      id: toKoofrNodeId(location),
      type: location.type,
    }),
    toLocations: (picks) =>
      toTopMostKoofrLocations(
        picks.map(({ id, type }) => ({ ...toKoofrLocation(id), type })),
      ),
  },
  readLocation: async (_session, location) => location,
  toTreeRoots: (session, locations, { everything }) =>
    toLocationsTreeNodes(session.places, {
      everything,
      items: locations.map(({ location }) => location),
    }),
  toNodeId: toKoofrNodeId,
  directives: {
    toTarget: (session, nodeId) =>
      toKoofrTarget(toKoofrLocation(nodeId), session.connectorId),
    toNodeIdOfTarget: (session, target) => {
      const location = toKoofrLocationOfTarget(target, session.connectorId)

      return location && isKoofrDirectiveInEffect(location)
        ? toKoofrNodeId(location)
        : undefined
    },
    toLooseKey: toKoofrLooseLocationKey,
  },
  toUserError: toKoofrUserError,
}
