import {
  getKoofrFileInfo,
  groupBy,
  KoofrApiError,
  type KoofrCredentials,
  type KoofrLocation,
  type KoofrPlace,
  toKoofrModifiedAt,
  toTopMostKoofrLocations,
} from "@oboku/shared"
import type { SynchronizeAbleItem } from "../types.js"
import { listKoofrTree } from "./listKoofrTree.js"

const isNotFound = (error: unknown) =>
  error instanceof KoofrApiError && error.status === 404

const findKoofrFileInfo = (
  credentials: KoofrCredentials,
  location: KoofrLocation,
) =>
  getKoofrFileInfo(credentials, location).catch(function undefinedWhenNotFound(
    error: unknown,
  ) {
    if (isNotFound(error)) return undefined

    throw error
  })

/** The paths of the items directly in `folderPath` that are a pick or hold one. */
const toChildPathsTowardPicks = (
  folderPath: string,
  pickedPaths: ReadonlyArray<string>,
) => {
  const prefix = folderPath === "/" ? "/" : `${folderPath}/`
  const childPaths = pickedPaths
    .filter((path) => path.startsWith(prefix))
    .map(function toChildPath(path) {
      const childPathEnd = path.indexOf("/", prefix.length)

      return childPathEnd === -1 ? path : path.slice(0, childPathEnd)
    })

  return Array.from(new Set(childPaths))
}

const toPickedTreeItems = async ({
  credentials,
  connectorId,
  pickedPaths,
  location,
  name,
}: {
  credentials: KoofrCredentials
  connectorId: string
  pickedPaths: ReadonlyArray<string>
  location: KoofrLocation
  name?: string
}): Promise<SynchronizeAbleItem<"koofr">[]> => {
  const file = await findKoofrFileInfo(credentials, location)

  if (!file) return []

  const item = {
    name: name ?? file.name,
    modifiedAt: toKoofrModifiedAt(file),
    linkData: {
      connectorId,
      mountId: location.mountId,
      filePath: location.path,
    },
  }

  if (file.type === "file") return [{ ...item, type: "file" }]

  const isPicked = pickedPaths.includes(location.path)
  const items = isPicked
    ? await listKoofrTree({ credentials, connectorId, directory: location })
    : (
        await Promise.all(
          toChildPathsTowardPicks(location.path, pickedPaths).map(
            function toPickedChildItems(path) {
              return toPickedTreeItems({
                credentials,
                connectorId,
                pickedPaths,
                location: { mountId: location.mountId, path },
              })
            },
          ),
        )
      ).flat()

  return [{ ...item, type: "folder", items }]
}

/**
 * The picks of a Koofr library sync as sync items, under the folders that
 * lead to them from the root of their place. A picked folder holds everything
 * under it. A pick that Koofr no longer finds is left out.
 */
export const listKoofrPickedTree = async ({
  credentials,
  connectorId,
  places,
  picks,
}: {
  credentials: KoofrCredentials
  connectorId: string
  places: ReadonlyArray<KoofrPlace>
  picks: ReadonlyArray<KoofrLocation>
}) => {
  const picksByMountId = groupBy(
    toTopMostKoofrLocations(picks),
    (pick) => pick.mountId,
  )
  const placeItems = await Promise.all(
    places.map(function toPlaceItems(place) {
      const pickedPaths = (picksByMountId[place.id] ?? []).map(
        (pick) => pick.path,
      )

      if (pickedPaths.length === 0) return []

      return toPickedTreeItems({
        credentials,
        connectorId,
        pickedPaths,
        location: { mountId: place.id, path: "/" },
        name: place.name,
      })
    }),
  )

  return placeItems.flat()
}
