import { useLingui } from "@lingui/react/macro"
import type { ShelfFolders, StoredDirectives } from "@oboku/shared"
import {
  keepPreviousData,
  queryOptions,
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import { useId, useState } from "react"
import type { ChildrenLoader } from "../../../common/FileTreeView"
import { errorToMessage } from "../../../errors/ErrorMessage"
import { isCancelError } from "../../../errors/errors.shared"
import { notifyError } from "../../../notifications/toasts"
import type { ConnectPromptProps } from "./ConnectPrompt"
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

const toUniqueBy = <T,>(items: ReadonlyArray<T>, toKey: (item: T) => string) =>
  items.filter(function isFirstWithItsKey(item, index) {
    return items.findIndex((other) => toKey(other) === toKey(item)) === index
  })

function TreePickerDialog<Session, Location>({
  browsing,
  session,
  locations,
  childrenLoader,
  connect,
  onClose,
  onLocationsChange,
}: {
  browsing: TreeBrowsing<Session, Location>
  session: Session
  locations: ReadonlyArray<Location>
  childrenLoader: ChildrenLoader
  connect?: ConnectPromptProps
  onClose: () => void
  onLocationsChange: (locations: Location[]) => void
}) {
  return (
    <PickLocationsDialog
      initialItems={browsing.toPickerRoots(session)}
      childrenLoader={childrenLoader}
      picks={locations.map(browsing.toPickedLocation)}
      connect={connect}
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
 *   through `useConnectorLibrarySyncForm`: a component cannot call a hook
 *   that a prop gives, because the prop can change between renders. Without
 *   it, the user cannot connect or pick, such as before they select a
 *   connector.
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
  shelfFolders,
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
  shelfFolders: ShelfFolders
  error?: string
}) {
  const { browsing } = plugin
  const { i18n } = useLingui()
  const queryClient = useQueryClient()
  const formId = useId()
  const [isTreePickerOpen, setIsTreePickerOpen] = useState(false)
  const librarySyncSession = useLibrarySyncSession({
    connection,
    meta: suppressGlobalErrorToast,
  })
  const session = librarySyncSession.data
  const treePickerSession = isTreePickerOpen
    ? librarySyncSession.lastConnectedSession
    : undefined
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
  const reportSourceError = (session: Session, error: unknown) => {
    if (isCancelError(error)) return

    if (plugin.isSessionError?.(error)) {
      librarySyncSession.endSession(session, error)
      return
    }

    notifyError(plugin.toUserError(error))
  }
  const toChildrenLoader = (
    browsing: TreeBrowsing<Session, Location>,
    session: Session,
  ): ChildrenLoader => ({
    load: function loadFolder(nodeId) {
      return browsing
        .loadFolder(session, nodeId)
        .catch(function reportSessionErrorAndRethrow(error: unknown) {
          // The tree does not report a failed refresh, which can also find the session ended.
          if (plugin.isSessionError?.(error)) {
            librarySyncSession.endSession(session, error)
          }

          throw error
        })
    },
    onError: function reportLoadError(error) {
      reportSourceError(session, error)
    },
  })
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
    onError: function reportPickError(error, { session }) {
      reportSourceError(session, error)
    },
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
    onError: function reportGrantError(error, { session }) {
      reportSourceError(session, error)
    },
    meta: suppressGlobalErrorToast,
  })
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
          childrenLoader: session && toChildrenLoader(browsing, session),
          isPending: false,
          helperText: undefined,
        }
      : {
          open: function openSourcePicker(session: Session) {
            pickInSourceMutation.mutate({ browsing, session })
          },
          childrenLoader: undefined,
          isPending: pickInSourceMutation.isPending,
          helperText: i18n._(SOURCE_PICKER_HELPER_TEXT),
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
  const { childrenLoader } = picking
  const locationsError = isEverythingChecked ? null : locationsQuery.error
  const connectError = librarySyncSession.error ?? locationsError ?? undefined
  const directivesMapping = plugin.directives
  const { connect } = librarySyncSession
  const isConnectionMissing = !connect
  const isReadingLocations = session !== undefined && locationsQuery.isFetching
  const connectPrompt: ConnectPromptProps = {
    onConnect: function connectToSource() {
      connect?.()
    },
    isConnecting: librarySyncSession.isConnecting || isReadingLocations,
    isDisabled: isConnectionMissing,
    ...(connectError
      ? { error: errorToMessage(plugin.toUserError(connectError), { i18n }) }
      : {}),
  }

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
        connect={connectPrompt}
        grantAccess={grantAccess}
        error={error}
        tree={
          session && roots
            ? {
                roots,
                childrenLoader,
                locationIds: nodeIds,
                shelfFolders,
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
      {treePickerSession && browsing.type === "tree" ? (
        <TreePickerDialog
          browsing={browsing}
          session={treePickerSession}
          locations={uniqueLocations}
          childrenLoader={toChildrenLoader(browsing, treePickerSession)}
          connect={session ? undefined : connectPrompt}
          onClose={function closePicker() {
            setIsTreePickerOpen(false)
          }}
          onLocationsChange={onLocationsChange}
        />
      ) : null}
    </>
  )
}
