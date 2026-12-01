import { Alert, Button } from "@mui/material"
import {
  type KoofrLibrarySyncDirectives,
  type KoofrLibrarySyncLocation,
  toTopMostKoofrLocations,
} from "@oboku/shared"
import { useMutation } from "@tanstack/react-query"
import { useState } from "react"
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
  toKoofrAncestorIds,
  toKoofrLooseNodeKey,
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

/** The Everything checkbox, the picks and the tree view of a Koofr library sync. */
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
    mutationFn: connectKoofr,
    meta: suppressGlobalErrorToast,
  })
  const [isPicking, setIsPicking] = useState(false)
  const session =
    connectMutation.data?.connectorId === connectorId
      ? connectMutation.data
      : undefined
  const connectError =
    connectMutation.error && !isCancelError(connectMutation.error)
      ? connectMutation.error
      : undefined
  const browser = session && {
    places: session.places,
    placeNodes: toPlaceNodes(session.places),
    loadFolder: createKoofrFolderLoader(session.credentials),
  }

  return (
    <>
      <LibrarySyncLocationsSection
        everything={{ isChecked: everything, onChange: onEverythingChange }}
        locationsCount={locations.length}
        onPick={function openPicker() {
          setIsPicking(true)
        }}
        isPickDisabled={!browser}
        error={error}
        tree={
          browser
            ? {
                roots: toLocationsTreeNodes(browser.places, {
                  everything,
                  items: locations,
                }),
                onLoadChildren: browser.loadFolder,
                locationIds: locations.map(toKoofrNodeId),
                directives: {
                  entries: directives
                    .filter(isKoofrDirectiveInEffect)
                    .map(function toEntry({ directives, ...location }) {
                      return { id: toKoofrNodeId(location), directives }
                    }),
                  toAncestorIds: toKoofrAncestorIds,
                  toLooseKey: toKoofrLooseNodeKey,
                  onChange: function setDirectives(entries) {
                    onDirectivesChange([
                      ...directives.filter(
                        (stored) => !isKoofrDirectiveInEffect(stored),
                      ),
                      ...entries.map(function toStoredDirectives({
                        id,
                        directives,
                      }) {
                        return { ...toKoofrLocation(id), directives }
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
      >
        <Button
          variant="outlined"
          disabled={!connectorId}
          loading={connectMutation.isPending}
          onClick={function connect() {
            connectMutation.mutate(connectorId)
          }}
        >
          {session ? "Reconnect" : "Connect"}
        </Button>
        {connectError ? (
          <Alert severity="error">{connectError.message}</Alert>
        ) : null}
      </LibrarySyncLocationsSection>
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
