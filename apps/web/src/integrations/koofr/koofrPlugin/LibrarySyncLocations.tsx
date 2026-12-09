import {
  type KoofrLibrarySyncDirectives,
  toKoofrLooseLocationKey,
  type KoofrLibrarySyncLocation,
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
  toKoofrNodeId,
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
  directives: ReadonlyArray<KoofrLibrarySyncDirectives>
  onDirectivesChange: (directives: KoofrLibrarySyncDirectives[]) => void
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
                  entries: directives
                    .filter(isKoofrDirectiveInEffect)
                    .map(function toEntry({
                      directives,
                      modifiedAt,
                      ...location
                    }) {
                      return {
                        id: toKoofrNodeId(location),
                        directives,
                        ...(modifiedAt ? { modifiedAt } : {}),
                      }
                    }),
                  toLooseKey: toKoofrLooseLocationKey,
                  onChange: function setDirectives(entries) {
                    onDirectivesChange([
                      ...directives.filter(
                        (stored) => !isKoofrDirectiveInEffect(stored),
                      ),
                      ...entries.map(function toStoredDirectives({
                        id,
                        ...stored
                      }) {
                        return { ...toKoofrLocation(id), ...stored }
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
