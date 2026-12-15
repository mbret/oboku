import {
  type KoofrLibrarySyncLocation,
  type StoredDirectives,
  toKoofrLooseLocationKey,
  toTopMostKoofrLocations,
} from "@oboku/shared"
import { LibrarySyncLocationsSection } from "../../plugins/common/LibrarySyncLocationsSection"
import type { PickedLocation } from "../../plugins/common/PickLocationsDialog"
import { useLibrarySyncConnection } from "../../plugins/common/useLibrarySyncConnection"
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
 * The Everything checkbox, the picker and the tree view of a Koofr library
 * sync. Give it a `key` per connector, as `useLibrarySyncConnection` asks.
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
  const connection = useLibrarySyncConnection({
    connectorId,
    connect: async function connectAndBrowse(connectorId: string) {
      const { places, credentials } = await connectKoofr(connectorId)

      return {
        places,
        placeNodes: toPlaceNodes(places),
        loadFolder: createKoofrFolderLoader(credentials),
      }
    },
  })
  const browser = connection.data
  const roots =
    browser &&
    toLocationsTreeNodes(browser.places, { everything, items: locations })
  const toLocationInTree = ({ target }: StoredDirectives) => {
    const location = toKoofrLocationOfTarget(target, connectorId)

    return location && isKoofrDirectiveInEffect(location) ? location : undefined
  }

  return (
    <LibrarySyncLocationsSection
      everything={{ isChecked: everything, onChange: onEverythingChange }}
      locationsCount={locations.length}
      error={error}
      connection={connection}
      connectError={connection.error?.message}
      picker={
        browser
          ? {
              initialItems: browser.placeNodes,
              onLoadChildren: browser.loadFolder,
              picks: locations.map(toPickedLocation),
              onConfirm: function pickLocations(picks) {
                onLocationsChange(
                  toTopMostKoofrLocations(
                    picks.map(toKoofrLibrarySyncLocation),
                  ),
                )
              },
            }
          : undefined
      }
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
                    ...directives.filter((stored) => !toLocationInTree(stored)),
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
  )
}
