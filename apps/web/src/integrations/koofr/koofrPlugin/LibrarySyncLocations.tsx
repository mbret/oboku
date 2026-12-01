import { Alert, Button } from "@mui/material"
import {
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
  toPickedTreeNodes,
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
  error,
}: {
  connectorId: string
  everything: boolean
  onEverythingChange: (everything: boolean) => void
  locations: ReadonlyArray<KoofrLibrarySyncLocation>
  onLocationsChange: (locations: KoofrLibrarySyncLocation[]) => void
  error?: string
}) {
  const connectKoofr = useConnectKoofr({ meta: suppressGlobalErrorToast })
  const connectMutation = useMutation({
    mutationFn: connectKoofr,
    meta: suppressGlobalErrorToast,
  })
  const [isPicking, setIsPicking] = useState(false)
  const connection =
    connectMutation.data?.connectorId === connectorId
      ? connectMutation.data
      : undefined
  const connectError =
    connectMutation.error && !isCancelError(connectMutation.error)
      ? connectMutation.error
      : undefined
  const loadFolder = connection
    ? createKoofrFolderLoader(connection.credentials)
    : undefined
  const tree =
    connection && loadFolder
      ? {
          roots: everything
            ? toPlaceNodes(connection.places)
            : toPickedTreeNodes(connection.places, locations),
          onLoadChildren: loadFolder,
        }
      : undefined

  return (
    <>
      <LibrarySyncLocationsSection
        everything={{ isChecked: everything, onChange: onEverythingChange }}
        locationsCount={locations.length}
        onPick={function openPicker() {
          setIsPicking(true)
        }}
        isPickDisabled={!connection}
        error={error}
        tree={tree}
      >
        <Button
          variant="outlined"
          disabled={!connectorId}
          loading={connectMutation.isPending}
          onClick={function connect() {
            connectMutation.mutate(connectorId)
          }}
        >
          {connection ? "Reconnect" : "Connect"}
        </Button>
        {connectError ? (
          <Alert severity="error">{connectError.message}</Alert>
        ) : null}
      </LibrarySyncLocationsSection>
      {isPicking && connection && loadFolder ? (
        <PickLocationsDialog
          initialItems={toPlaceNodes(connection.places)}
          onLoadChildren={loadFolder}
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
