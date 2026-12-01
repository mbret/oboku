import type { KoofrLibrarySyncLocation } from "../plugins/koofr"
import type { KoofrLocation, KoofrPlace } from "./index"

const isInsideKoofrFolder = (location: KoofrLocation, folder: KoofrLocation) =>
  location.mountId === folder.mountId &&
  location.path !== folder.path &&
  (folder.path === "/" || location.path.startsWith(`${folder.path}/`))

const isSameKoofrLocation = (left: KoofrLocation, right: KoofrLocation) =>
  left.mountId === right.mountId && left.path === right.path

/** The locations that no other location of the list holds, each once. */
export const toTopMostKoofrLocations = <T extends KoofrLocation>(
  locations: ReadonlyArray<T>,
) =>
  locations.filter(function isHeldByNoOtherLocation(location, index) {
    const isListedEarlier = locations
      .slice(0, index)
      .some((other) => isSameKoofrLocation(other, location))
    const isInsideOtherLocation = locations.some((other) =>
      isInsideKoofrFolder(location, other),
    )

    return !isListedEarlier && !isInsideOtherLocation
  })

/**
 * The paths of the items directly in `folderPath` that are one of `paths` or
 * hold one, each once.
 */
const toChildPathsToward = (
  folderPath: string,
  paths: ReadonlyArray<string>,
) => {
  const prefix = folderPath === "/" ? "/" : `${folderPath}/`
  const childPaths = paths
    .filter((path) => path !== folderPath && path.startsWith(prefix))
    .map(function toChildPath(path) {
      const childPathEnd = path.indexOf("/", prefix.length)

      return childPathEnd === -1 ? path : path.slice(0, childPathEnd)
    })

  return Array.from(new Set(childPaths))
}

const toNameOfPath = (path: string) => path.slice(path.lastIndexOf("/") + 1)

export type KoofrPickedTreeNode = {
  location: KoofrLocation
  name: string
  type: KoofrLibrarySyncLocation["type"]
  /** A picked folder holds everything under it, which this tree leaves out. */
  isPicked: boolean
  children: KoofrPickedTreeNode[]
}

/**
 * What a Koofr library sync covers: each pick under the folders that lead to
 * it from the root of its place, which is named after the place. Everything
 * picks the root of every place. A pick inside another pick is left out, and
 * so is a pick in a place the account no longer has.
 */
export const toKoofrPickedTree = (
  places: ReadonlyArray<KoofrPlace>,
  {
    everything,
    items,
  }: { everything: boolean; items: ReadonlyArray<KoofrLibrarySyncLocation> },
): KoofrPickedTreeNode[] => {
  const placeRoots: KoofrLibrarySyncLocation[] = places.map(
    function toPlaceRoot(place) {
      return { mountId: place.id, path: "/", type: "folder" }
    },
  )
  const picks = everything ? placeRoots : toTopMostKoofrLocations(items)

  const toNode = (
    location: KoofrLocation,
    name: string,
  ): KoofrPickedTreeNode => {
    const picksOfPlace = picks.filter(
      (pick) => pick.mountId === location.mountId,
    )
    const pick = picksOfPlace.find((pick) => pick.path === location.path)

    if (pick) {
      return { location, name, type: pick.type, isPicked: true, children: [] }
    }

    return {
      location,
      name,
      type: "folder",
      isPicked: false,
      children: toChildPathsToward(
        location.path,
        picksOfPlace.map((pick) => pick.path),
      ).map(function toChildNode(path) {
        return toNode({ mountId: location.mountId, path }, toNameOfPath(path))
      }),
    }
  }

  return places
    .filter((place) => picks.some((pick) => pick.mountId === place.id))
    .map(function toPlaceNode(place) {
      return toNode({ mountId: place.id, path: "/" }, place.name)
    })
}
