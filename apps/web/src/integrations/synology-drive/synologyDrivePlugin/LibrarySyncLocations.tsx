import type { StoredDirectives } from "@oboku/shared"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useHttpClientApi } from "../../../http"
import { LibrarySyncLocationsSection } from "../../plugins/common/LibrarySyncLocationsSection"
import type { PickedLocation } from "../../plugins/common/PickLocationsDialog"
import { useLibrarySyncConnection } from "../../plugins/common/useLibrarySyncConnection"
import { useRequestSynologyDriveSession } from "./auth/auth"
import {
  createSynologyDriveFolderLoader,
  createSynologyDrivePicksQueryOptions,
  toFolderLoaderWithoutRoots,
  toPickNodes,
  toSynologyDriveFileIdOfTarget,
  toSynologyDriveNodes,
  toSynologyDriveTarget,
} from "./browsing/locations"
import { browseSynologyDrive } from "./client"
import { toSynologyDriveErrorMessage } from "./errors"

const suppressGlobalErrorToast = { suppressGlobalErrorToast: true }

/** A library sync stores no type, so each location counts as a file. */
const toPickedLocation = (fileId: string): PickedLocation => ({
  id: fileId,
  type: "file",
})

/**
 * The picker and the tree view of a Synology Drive library sync. Give it a
 * `key` per connector, as `useLibrarySyncConnection` asks.
 */
export function LibrarySyncLocations({
  connectorId,
  locations,
  onLocationsChange,
  directives,
  onDirectivesChange,
}: {
  connectorId: string
  locations: ReadonlyArray<string>
  onLocationsChange: (locations: string[]) => void
  directives: ReadonlyArray<StoredDirectives>
  onDirectivesChange: (directives: StoredDirectives[]) => void
}) {
  const httpClientApi = useHttpClientApi()
  const requestSynologyDriveSession = useRequestSynologyDriveSession({
    meta: suppressGlobalErrorToast,
  })
  const connection = useLibrarySyncConnection({
    connectorId,
    connect: async function connectAndBrowse(connectorId: string) {
      const session = await requestSynologyDriveSession({
        connectorId,
        forceRefresh: true,
      })
      const { items } = await browseSynologyDrive({ httpClientApi, session })

      return { session, rootNodes: toSynologyDriveNodes(items) }
    },
  })
  const browser = connection.data
  const picksQuery = useQuery({
    ...createSynologyDrivePicksQueryOptions({
      httpClientApi,
      session: browser?.session,
      fileIds: locations,
    }),
    placeholderData: keepPreviousData,
  })
  const loadFolder =
    browser &&
    createSynologyDriveFolderLoader({
      httpClientApi,
      session: browser.session,
      onSessionError: connection.disconnect,
    })
  const connectError = connection.error ?? picksQuery.error ?? undefined
  const locationIds = Array.from(new Set(locations))
  const roots = picksQuery.data && toPickNodes(picksQuery.data, locationIds)
  const pickedLocations = locationIds.map(toPickedLocation)
  const toFileIdInTree = ({ target }: StoredDirectives) =>
    toSynologyDriveFileIdOfTarget(target, connectorId)

  return (
    <LibrarySyncLocationsSection
      locationsCount={locationIds.length}
      connection={{
        ...connection,
        isConnecting: connection.isConnecting || picksQuery.isLoading,
      }}
      connectError={connectError && toSynologyDriveErrorMessage(connectError)}
      picker={
        browser && loadFolder
          ? {
              initialItems: browser.rootNodes,
              onLoadChildren: loadFolder,
              picks: pickedLocations,
              onConfirm: function pickLocations(picks) {
                onLocationsChange(picks.map((pick) => pick.id))
              },
            }
          : undefined
      }
      tree={
        loadFolder && roots
          ? {
              roots,
              onLoadChildren: toFolderLoaderWithoutRoots(loadFolder, roots),
              locationIds,
              directives: {
                entries: directives.flatMap(function toEntry(stored) {
                  const fileId = toFileIdInTree(stored)

                  return fileId
                    ? [{ id: fileId, directives: stored.directives }]
                    : []
                }),
                onChange: function setDirectives(entries) {
                  onDirectivesChange([
                    ...directives.filter((stored) => !toFileIdInTree(stored)),
                    ...entries.flatMap(function toStoredDirectives({
                      id,
                      directives,
                    }) {
                      const target = toSynologyDriveTarget(id, connectorId)

                      return target ? [{ target, directives }] : []
                    }),
                  ])
                },
              },
              onRemoveLocations: function removeLocations(removedIds) {
                onLocationsChange(
                  locationIds.filter(function isKept(fileId) {
                    return !removedIds.includes(fileId)
                  }),
                )
              },
            }
          : undefined
      }
    />
  )
}
