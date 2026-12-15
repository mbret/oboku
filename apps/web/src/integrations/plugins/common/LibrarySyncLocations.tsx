import type { StoredDirectives } from "@oboku/shared"
import {
  keepPreviousData,
  queryOptions,
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import { useId, useState } from "react"
import type { LazyTreeViewProps, TreeNode } from "../../../common/FileTreeView"
import { errorToMessage } from "../../../errors/ErrorMessage"
import { isCancelError } from "../../../errors/errors.shared"
import { notifyError } from "../../../notifications/toasts"
import { LibrarySyncLocationsSection } from "./LibrarySyncLocationsSection"
import type {
  LocationsTreePlugin,
  SourcePickerBrowsing,
  TreeBrowsing,
} from "./locationsTreePlugin"
import { PickLocationsDialog } from "./PickLocationsDialog"
import { SOURCE_PICKER_HELPER_TEXT } from "./sourcePickerHelperText"
import {
  type LibrarySyncConnection,
  useLibrarySyncSession,
} from "./useLibrarySyncSession"

const suppressGlobalErrorToast = { suppressGlobalErrorToast: true }

const TEMPORARY_ERROR_RETRY_COUNT = 3

const toLocationQueryOptions = <Session, Location, Item>({
  formId,
  connectStartedAt,
  plugin,
  session,
  location,
}: {
  formId: string
  connectStartedAt: number
  plugin: LocationsTreePlugin<Session, Location, Item>
  session: Session
  location: Location
}) =>
  queryOptions({
    queryKey: [
      "library-sync-location",
      formId,
      connectStartedAt,
      plugin.toNodeId(location),
    ],
    queryFn: async function readLocation() {
      return { location, item: await plugin.readLocation(session, location) }
    },
    retry: function retryTemporaryError(failureCount, error) {
      const isTemporary = plugin.isTemporaryError?.(error) ?? false

      return isTemporary && failureCount < TEMPORARY_ERROR_RETRY_COUNT
    },
  })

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

const loadNoChildren = async (): Promise<TreeNode[]> => []

const toUniqueBy = <T,>(items: ReadonlyArray<T>, toKey: (item: T) => string) =>
  items.filter(function isFirstWithItsKey(item, index) {
    return items.findIndex((other) => toKey(other) === toKey(item)) === index
  })

function TreePickerDialog<Session, Location>({
  browsing,
  session,
  locations,
  loadFolder,
  onClose,
  onLocationsChange,
}: {
  browsing: TreeBrowsing<Session, Location>
  session: Session
  locations: ReadonlyArray<Location>
  loadFolder: LazyTreeViewProps["onLoadChildren"]
  onClose: () => void
  onLocationsChange: (locations: Location[]) => void
}) {
  return (
    <PickLocationsDialog
      initialItems={browsing.toPickerRoots(session)}
      onLoadChildren={loadFolder}
      picks={locations.map(browsing.toPickedLocation)}
      onClose={onClose}
      onConfirm={function pickLocations(picks) {
        onLocationsChange(browsing.toLocations(picks))
        onClose()
      }}
    />
  )
}

/**
 * The picker and the tree view of a library sync, for a source that `plugin`
 * implements. Give it a `key` per connection, as `useLibrarySyncSession` asks.
 * - `connection` comes from the hooks of the source, such as `useConnectKoofr`
 *   through `toConnectorConnection`: a component cannot call a hook that a
 *   prop gives, because the prop can change between renders. Without it, the
 *   user cannot connect or pick, such as before they select a connector.
 * - Each stored location is read once per session, so an edit reads only the
 *   new locations. While Everything is checked, none is read.
 */
export function LibrarySyncLocations<Session, Location, Item>({
  plugin,
  connection,
  locations,
  onLocationsChange,
  everything,
  directives,
  error,
}: {
  plugin: LocationsTreePlugin<Session, Location, Item>
  connection: LibrarySyncConnection<Session> | undefined
  locations: ReadonlyArray<Location>
  onLocationsChange: (locations: Location[]) => void
  everything?: { isChecked: boolean; onChange: (isChecked: boolean) => void }
  directives?: {
    stored: ReadonlyArray<StoredDirectives>
    onChange: (directives: StoredDirectives[]) => void
  }
  error?: string
}) {
  const { browsing } = plugin
  const queryClient = useQueryClient()
  const formId = useId()
  const [isTreePickerOpen, setIsTreePickerOpen] = useState(false)
  const librarySyncSession = useLibrarySyncSession({
    connection,
    meta: suppressGlobalErrorToast,
  })
  const session = librarySyncSession.data
  const { connectStartedAt } = librarySyncSession
  const isEverythingChecked = everything?.isChecked ?? false
  const locationsQuery = useQuery({
    queryKey: ["library-sync-locations", formId, connectStartedAt, locations],
    queryFn:
      session && !isEverythingChecked
        ? function readLocations() {
            return Promise.all(
              toUniqueBy(locations, plugin.toNodeId).map(
                function readLocationOnce(location) {
                  return queryClient.ensureQueryData(
                    toLocationQueryOptions({
                      formId,
                      connectStartedAt,
                      plugin,
                      session,
                      location,
                    }),
                  )
                },
              ),
            )
          }
        : skipToken,
    placeholderData: keepPreviousData,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  })
  const reportSourceError = function reportSourceError(error: unknown) {
    if (isCancelError(error)) return

    notifyError(plugin.toUserError(error))

    if (plugin.isSessionError?.(error)) {
      setIsTreePickerOpen(false)
      librarySyncSession.disconnect()
    }
  }
  const pickInSourceMutation = useMutation({
    mutationFn: function pickInSource({
      browsing,
      session,
    }: {
      browsing: SourcePickerBrowsing<Session, Location>
      session: Session
    }) {
      return browsing.pick(session)
    },
    onSuccess: function addPickedLocations(pickedLocations) {
      onLocationsChange(
        toUniqueBy([...locations, ...pickedLocations], plugin.toNodeId),
      )
    },
    onError: reportSourceError,
    meta: suppressGlobalErrorToast,
  })
  const grantAccessMutation = useMutation({
    mutationFn: function grantAccess({
      browsing,
      session,
      locations,
    }: {
      browsing: SourcePickerBrowsing<Session, Location>
      session: Session
      locations: ReadonlyArray<Location>
    }) {
      return browsing.grantAccess(session, locations)
    },
    onSuccess: function readGrantedLocationsAgain(_, { session, locations }) {
      for (const location of locations) {
        queryClient.removeQueries({
          queryKey: toLocationQueryOptions({
            formId,
            connectStartedAt,
            plugin,
            session,
            location,
          }).queryKey,
        })
      }

      return locationsQuery.refetch()
    },
    onError: reportSourceError,
    meta: suppressGlobalErrorToast,
  })
  // Compute the tree view's props after the last hook call: React Compiler
  // memoizes no value whose computation spans a hook call, and the tree view
  // closes its open folders when it gets a new `roots` array. The JSX calls no
  // function on these values, nor on an object with a callback that captures
  // one: the compiler would then compute `roots` again each time the JSX
  // changes. So `picking` does not hold `grantAccess`, which captures
  // `notFoundLocations`.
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
  const notFoundLocations =
    treeLocations?.flatMap(function toNotFoundLocation({ location, item }) {
      return item === undefined ? [location] : []
    }) ?? []
  const picking =
    browsing.type === "tree"
      ? {
          open: function openTreePicker() {
            setIsTreePickerOpen(true)
          },
          loadFolder:
            session &&
            async function loadFolderOrReportError(nodeId: string) {
              try {
                return await browsing.loadFolder(session, nodeId)
              } catch (error) {
                reportSourceError(error)
                return []
              }
            },
          isPending: false,
          helperText: undefined,
        }
      : {
          open: function openSourcePicker(session: Session) {
            pickInSourceMutation.mutate({ browsing, session })
          },
          loadFolder: loadNoChildren,
          isPending: pickInSourceMutation.isPending,
          helperText: SOURCE_PICKER_HELPER_TEXT,
        }
  const grantAccess =
    browsing.type === "source-picker" && session && notFoundLocations.length > 0
      ? {
          isGranting: grantAccessMutation.isPending,
          onGrant: function grantAccessToNotFoundLocations() {
            grantAccessMutation.mutate({
              browsing,
              session,
              locations: notFoundLocations,
            })
          },
        }
      : undefined
  const { loadFolder } = picking
  const locationsError = isEverythingChecked ? null : locationsQuery.error
  const connectError = librarySyncSession.error ?? locationsError ?? undefined
  const directivesMapping = plugin.directives
  const { connect } = librarySyncSession
  const isConnectionMissing = !connect

  return (
    <>
      <LibrarySyncLocationsSection
        everything={everything}
        locationsCount={nodeIds.length}
        onPick={function pickOnceConnected() {
          if (session) {
            picking.open(session)
            return
          }

          connect?.({ onSuccess: picking.open })
        }}
        isPickDisabled={isConnectionMissing}
        isPickPending={picking.isPending}
        pickHelperText={picking.helperText}
        connect={{
          onConnect: function connectToSource() {
            connect?.()
          },
          isConnecting:
            librarySyncSession.isConnecting || locationsQuery.isFetching,
          isDisabled: isConnectionMissing,
          ...(connectError
            ? { error: errorToMessage(plugin.toUserError(connectError)) }
            : {}),
        }}
        grantAccess={grantAccess}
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
      {isTreePickerOpen && browsing.type === "tree" && session && loadFolder ? (
        <TreePickerDialog
          browsing={browsing}
          session={session}
          locations={uniqueLocations}
          loadFolder={loadFolder}
          onClose={function closePicker() {
            setIsTreePickerOpen(false)
          }}
          onLocationsChange={onLocationsChange}
        />
      ) : null}
    </>
  )
}
