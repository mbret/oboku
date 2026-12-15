import type { StoredDirectives } from "@oboku/shared"
import {
  keepPreviousData,
  skipToken,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import { useState } from "react"
import type { LazyTreeViewProps, TreeNode } from "../../../common/FileTreeView"
import { errorToMessage } from "../../../errors/ErrorMessage"
import { notifyError } from "../../../notifications/toasts"
import { LibrarySyncLocationsSection } from "./LibrarySyncLocationsSection"
import type { LocationsTreePlugin } from "./locationsTreePlugin"
import { PickLocationsDialog } from "./PickLocationsDialog"
import { useLibrarySyncSession } from "./useLibrarySyncSession"

const suppressGlobalErrorToast = { suppressGlobalErrorToast: true }

/** Each node shows once, at the top, such as a pick inside another pick. */
const toFolderLoaderWithoutRoots = (
  loadFolder: LazyTreeViewProps["onLoadChildren"],
  roots: ReadonlyArray<TreeNode>,
): LazyTreeViewProps["onLoadChildren"] =>
  async function loadFolderWithoutRoots(nodeId) {
    const children = await loadFolder(nodeId)

    return children.filter(function isNotARoot(child) {
      return !roots.some((root) => root.id === child.id)
    })
  }

const createFolderLoader = <Session, Location, Item>({
  plugin,
  session,
  onSessionError,
}: {
  plugin: LocationsTreePlugin<Session, Location, Item>
  session: Session
  onSessionError: () => void
}): LazyTreeViewProps["onLoadChildren"] =>
  async function loadFolder(nodeId) {
    try {
      return await plugin.loadFolder(session, nodeId)
    } catch (error) {
      notifyError(plugin.toUserError(error))
      if (plugin.isSessionError?.(error)) onSessionError()
      return []
    }
  }

const toUniqueBy = <T,>(items: ReadonlyArray<T>, toKey: (item: T) => string) =>
  items.filter(function isFirstWithItsKey(item, index) {
    return items.findIndex((other) => toKey(other) === toKey(item)) === index
  })

/**
 * The picker and the tree view of a library sync, for a source that `plugin`
 * implements and that signs in with a connector. Give it a `key` per
 * connector, as `useLibrarySyncSession` asks.
 * - `connect` comes from the connect hook of the source, such as
 *   `useConnectKoofr`: a component cannot call a hook that a prop gives,
 *   because the prop can change between renders.
 * - Each stored location is read once per session, so an edit reads only the
 *   new locations. While Everything is checked, none is read.
 */
export function LibrarySyncLocations<Session, Location, Item>({
  plugin,
  connect,
  connectorId,
  locations,
  onLocationsChange,
  everything,
  directives,
  error,
}: {
  plugin: LocationsTreePlugin<Session, Location, Item>
  connect: (connectorId: string) => Promise<Session>
  connectorId: string
  locations: ReadonlyArray<Location>
  onLocationsChange: (locations: Location[]) => void
  everything?: { isChecked: boolean; onChange: (isChecked: boolean) => void }
  directives?: {
    stored: ReadonlyArray<StoredDirectives>
    onChange: (directives: StoredDirectives[]) => void
  }
  error?: string
}) {
  const queryClient = useQueryClient()
  const [isPicking, setIsPicking] = useState(false)
  const librarySyncSession = useLibrarySyncSession({
    connectorId,
    connect: async function connectAndListPickerRoots(connectorId: string) {
      const session = await connect(connectorId)

      return { session, pickerRoots: plugin.toPickerRoots(session) }
    },
    meta: suppressGlobalErrorToast,
  })
  const session = librarySyncSession.data?.session
  const { connectStartedAt } = librarySyncSession
  const isEverythingChecked = everything?.isChecked ?? false
  const locationsQuery = useQuery({
    queryKey: [
      "library-sync-locations",
      connectorId,
      connectStartedAt,
      locations,
    ],
    queryFn:
      session && !isEverythingChecked
        ? function readLocations() {
            return Promise.all(
              toUniqueBy(locations, plugin.toNodeId).map(
                function readLocationOnce(location) {
                  return queryClient.ensureQueryData({
                    queryKey: [
                      "library-sync-location",
                      connectorId,
                      connectStartedAt,
                      plugin.toNodeId(location),
                    ],
                    queryFn: async function readLocation() {
                      return {
                        location,
                        item: await plugin.readLocation(session, location),
                      }
                    },
                  })
                },
              ),
            )
          }
        : skipToken,
    placeholderData: keepPreviousData,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  })
  // Compute the tree view's props after the last hook call: React Compiler
  // memoizes no value whose computation spans a hook call, and the tree view
  // closes its open folders when it gets a new `roots` array.
  const uniqueLocations = toUniqueBy(locations, plugin.toNodeId)
  const nodeIds = uniqueLocations.map(plugin.toNodeId)
  const locationsWithItems = locationsQuery.data?.filter(
    function isStillPicked({ location }) {
      return nodeIds.includes(plugin.toNodeId(location))
    },
  )
  const treeLocations = isEverythingChecked ? [] : locationsWithItems
  const roots =
    session &&
    treeLocations &&
    plugin.toTreeRoots(session, treeLocations, {
      everything: isEverythingChecked,
    })
  const pickedLocations = uniqueLocations.map(plugin.toPickedLocation)
  const loadFolder =
    session &&
    createFolderLoader({
      plugin,
      session,
      onSessionError: function disconnect() {
        setIsPicking(false)
        librarySyncSession.disconnect()
      },
    })
  const locationsError = isEverythingChecked ? null : locationsQuery.error
  const connectError = librarySyncSession.error ?? locationsError ?? undefined
  const directivesMapping = plugin.directives
  const isConnectorMissing = !connectorId

  return (
    <>
      <LibrarySyncLocationsSection
        everything={everything}
        locationsCount={nodeIds.length}
        onPick={function openPicker() {
          if (session) {
            setIsPicking(true)
            return
          }

          librarySyncSession.connect({
            onSuccess: function openPickerOnceConnected() {
              setIsPicking(true)
            },
          })
        }}
        isPickDisabled={isConnectorMissing}
        connect={{
          onConnect: function connectToSource() {
            librarySyncSession.connect()
          },
          isConnecting:
            librarySyncSession.isConnecting || locationsQuery.isFetching,
          isDisabled: isConnectorMissing,
          ...(connectError
            ? { error: errorToMessage(plugin.toUserError(connectError)) }
            : {}),
        }}
        error={error}
        tree={
          session && loadFolder && roots
            ? {
                roots,
                onLoadChildren: toFolderLoaderWithoutRoots(loadFolder, roots),
                locationIds: nodeIds,
                directives: directives &&
                  directivesMapping && {
                    entries: directives.stored.flatMap(function toEntry({
                      target,
                      directives,
                    }) {
                      const id = directivesMapping.toNodeIdOfTarget(
                        session,
                        target,
                      )

                      return id ? [{ id, directives }] : []
                    }),
                    toLooseKey: directivesMapping.toLooseKey,
                    onChange: function setDirectives(entries) {
                      directives.onChange([
                        ...directives.stored.filter(
                          function isTargetOutsideSession({ target }) {
                            return !directivesMapping.toNodeIdOfTarget(
                              session,
                              target,
                            )
                          },
                        ),
                        ...entries.flatMap(function toStoredDirectives({
                          id,
                          directives,
                        }) {
                          const target = directivesMapping.toTarget(session, id)

                          return target ? [{ target, directives }] : []
                        }),
                      ])
                    },
                  },
                onRemoveLocations: function removeLocations(removedIds) {
                  onLocationsChange(
                    locations.filter(function isKept(location) {
                      return !removedIds.includes(plugin.toNodeId(location))
                    }),
                  )
                },
              }
            : undefined
        }
      />
      {isPicking && librarySyncSession.data && loadFolder ? (
        <PickLocationsDialog
          initialItems={librarySyncSession.data.pickerRoots}
          onLoadChildren={loadFolder}
          picks={pickedLocations}
          onClose={function closePicker() {
            setIsPicking(false)
          }}
          onConfirm={function pickLocations(picks) {
            onLocationsChange(plugin.toLocations(picks))
            setIsPicking(false)
          }}
        />
      ) : null}
    </>
  )
}
