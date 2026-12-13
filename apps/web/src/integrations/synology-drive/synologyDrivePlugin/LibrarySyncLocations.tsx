import type { StoredDirectives } from "@oboku/shared"
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { isMasterKeyRemembered } from "../../../auth/AuthorizeActionDialog"
import { isCancelError } from "../../../errors/errors.shared"
import { useHttpClientApi } from "../../../http"
import { LibrarySyncLocationsSection } from "../../plugins/common/LibrarySyncLocationsSection"
import {
  type PickedLocation,
  PickLocationsDialog,
} from "../../plugins/common/PickLocationsDialog"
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
 * The picks and the tree view of a Synology Drive library sync. It connects
 * on mount when the master key is remembered. Give it a `key` per connector:
 * its session and its pending picker belong to one connector.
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
  const connectMutation = useMutation({
    mutationFn: async function connectAndBrowse(connectorId: string) {
      const session = await requestSynologyDriveSession({
        connectorId,
        forceRefresh: true,
      })
      const { items } = await browseSynologyDrive({ httpClientApi, session })

      return { session, rootNodes: toSynologyDriveNodes(items) }
    },
    meta: suppressGlobalErrorToast,
  })
  const browser = connectMutation.data
  const picksQuery = useQuery({
    ...createSynologyDrivePicksQueryOptions({
      httpClientApi,
      session: browser?.session,
      fileIds: locations,
    }),
    placeholderData: keepPreviousData,
  })
  const [isPicking, setIsPicking] = useState(false)
  const loadFolder =
    browser &&
    createSynologyDriveFolderLoader({
      httpClientApi,
      session: browser.session,
      onSessionError: function disconnectOnSessionError() {
        setIsPicking(false)
        connectMutation.reset()
      },
    })

  useEffect(
    function connectWhenMasterKeyIsRemembered() {
      if (connectorId && isMasterKeyRemembered()) {
        connectMutation.mutate(connectorId)
      }
    },
    [connectorId, connectMutation.mutate],
  )

  const connectError =
    connectMutation.error && !isCancelError(connectMutation.error)
      ? connectMutation.error
      : (picksQuery.error ?? undefined)
  const locationIds = Array.from(new Set(locations))
  const roots = picksQuery.data && toPickNodes(picksQuery.data, locationIds)
  const pickedLocations = locationIds.map(toPickedLocation)
  const toFileIdInTree = ({ target }: StoredDirectives) =>
    toSynologyDriveFileIdOfTarget(target, connectorId)

  return (
    <>
      <LibrarySyncLocationsSection
        locationsCount={locationIds.length}
        onPick={function openPicker() {
          if (browser) {
            setIsPicking(true)
            return
          }

          connectMutation.mutate(connectorId, {
            onSuccess: function openPickerOnceConnected() {
              setIsPicking(true)
            },
          })
        }}
        isPickDisabled={!connectorId}
        connect={{
          onConnect: function connectOnClick() {
            connectMutation.mutate(connectorId)
          },
          isConnecting: connectMutation.isPending || picksQuery.isLoading,
          isDisabled: !connectorId,
          ...(connectError
            ? { error: toSynologyDriveErrorMessage(connectError) }
            : {}),
        }}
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
      {isPicking && browser && loadFolder ? (
        <PickLocationsDialog
          initialItems={browser.rootNodes}
          onLoadChildren={loadFolder}
          picks={pickedLocations}
          onClose={function closePicker() {
            setIsPicking(false)
          }}
          onConfirm={function pickLocations(picks) {
            onLocationsChange(picks.map((pick) => pick.id))
            setIsPicking(false)
          }}
        />
      ) : null}
    </>
  )
}
