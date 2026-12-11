import {
  type KoofrLibrarySyncLocation,
  type StoredDirectives,
  toKoofrLooseLocationKey,
  toTopMostKoofrLocations,
} from "@oboku/shared"
import { useMutation } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { isMasterKeyRemembered } from "../../../auth/AuthorizeActionDialog"
import { isCancelError } from "../../../errors/errors.shared"
import { LibrarySyncLocationsSection } from "../../plugins/common/LibrarySyncLocationsSection"
import {
  type PickedLocation,
  PickLocationsDialog,
} from "../../plugins/common/PickLocationsDialog"
import {
  toKoofrLocation,
  toKoofrLocationOfTarget,
  toKoofrNodeId,
  toKoofrTarget,
  isKoofrDirectiveInEffect,
  toLocationsTreeNodes,
  toPlaceNodes,
} from "./browse"
import { createKoofrFolderLoader, useConnectKoofr } from "./connect"

const suppressGlobalErrorToast = { suppressGlobalErrorToast: true }

const toPickedLocation = (
  location: KoofrLibrarySyncLocation,
): PickedLocation => ({ id: toKoofrNodeId(location), type: location.type })

const toKoofrLibrarySyncLocation = ({
  id,
  type,
}: PickedLocation): KoofrLibrarySyncLocation => ({
  ...toKoofrLocation(id),
  type,
})

/**
 * The Everything checkbox, the picks and the tree view of a Koofr library
 * sync. It connects on mount when the app password is remembered. Give it a
 * `key` per connector: its connection and its pending picker belong to one
 * connector.
 */
export function LibrarySyncLocations({
  connectorId,
  everything,
  onEverythingChange,
  locations,
  onLocationsChange,
  directives,
  onDirectivesChange,
  error,
}: {
  connectorId: string
  everything: boolean
  onEverythingChange: (everything: boolean) => void
  locations: ReadonlyArray<KoofrLibrarySyncLocation>
  onLocationsChange: (locations: KoofrLibrarySyncLocation[]) => void
  directives: ReadonlyArray<StoredDirectives>
  onDirectivesChange: (directives: StoredDirectives[]) => void
  error?: string
}) {
  const connectKoofr = useConnectKoofr({ meta: suppressGlobalErrorToast })
  const connectMutation = useMutation({
    mutationFn: async function connectAndBrowse(connectorId: string) {
      const { places, credentials } = await connectKoofr(connectorId)

      return {
        places,
        placeNodes: toPlaceNodes(places),
        loadFolder: createKoofrFolderLoader(credentials),
      }
    },
    meta: suppressGlobalErrorToast,
  })
  const [isPicking, setIsPicking] = useState(false)

  useEffect(
    function connectWhenAppPasswordIsRemembered() {
      if (connectorId && isMasterKeyRemembered()) {
        connectMutation.mutate(connectorId)
      }
    },
    [connectorId, connectMutation.mutate],
  )
  const browser = connectMutation.data
  const connectError =
    connectMutation.error && !isCancelError(connectMutation.error)
      ? connectMutation.error
      : undefined
  const roots =
    browser &&
    toLocationsTreeNodes(browser.places, { everything, items: locations })
  const toLocationInTree = ({ target }: StoredDirectives) => {
    const location = toKoofrLocationOfTarget(target, connectorId)

    return location && isKoofrDirectiveInEffect(location) ? location : undefined
  }

  return (
    <>
      <LibrarySyncLocationsSection
        everything={{ isChecked: everything, onChange: onEverythingChange }}
        locationsCount={locations.length}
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
          onConnect: function connect() {
            connectMutation.mutate(connectorId)
          },
          isConnecting: connectMutation.isPending,
          isDisabled: !connectorId,
          ...(connectError ? { error: connectError.message } : {}),
        }}
        error={error}
        tree={
          browser && roots
            ? {
                roots,
                onLoadChildren: browser.loadFolder,
                locationIds: locations.map(toKoofrNodeId),
                directives: {
                  entries: directives.flatMap(function toEntry(stored) {
                    const location = toLocationInTree(stored)

                    return location
                      ? [
                          {
                            id: toKoofrNodeId(location),
                            directives: stored.directives,
                          },
                        ]
                      : []
                  }),
                  toLooseKey: toKoofrLooseLocationKey,
                  onChange: function setDirectives(entries) {
                    onDirectivesChange([
                      ...directives.filter(
                        (stored) => !toLocationInTree(stored),
                      ),
                      ...entries.flatMap(function toStoredDirectives({
                        id,
                        directives,
                      }) {
                        const target = toKoofrTarget(
                          toKoofrLocation(id),
                          connectorId,
                        )

                        return target ? [{ target, directives }] : []
                      }),
                    ])
                  },
                },
                onRemoveLocations: function removeLocations(locationIds) {
                  onLocationsChange(
                    locations.filter(function isKept(location) {
                      return !locationIds.includes(toKoofrNodeId(location))
                    }),
                  )
                },
              }
            : undefined
        }
      />
      {isPicking && browser ? (
        <PickLocationsDialog
          initialItems={browser.placeNodes}
          onLoadChildren={browser.loadFolder}
          picks={locations.map(toPickedLocation)}
          onClose={function closePicker() {
            setIsPicking(false)
          }}
          onConfirm={function pickLocations(picks) {
            onLocationsChange(
              toTopMostKoofrLocations(picks.map(toKoofrLibrarySyncLocation)),
            )
            setIsPicking(false)
          }}
        />
      ) : null}
    </>
  )
}
