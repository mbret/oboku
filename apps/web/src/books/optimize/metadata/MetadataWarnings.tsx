import { plural } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import { Alert, Stack } from "@mui/material"
import { memo } from "react"
import { useWatch } from "react-hook-form"
import { useBookOptimize } from "../BookOptimizeProvider"
import {
  CONTAINER_LABELS,
  hasWritableMetadataTarget,
  identifierDestinations,
  resolveMetadataTargets,
} from "./identifiers/containers"
import { identifierSchemeLabel } from "./identifiers/schemes"

export const MetadataWarnings = memo(function MetadataWarnings() {
  // react-hook-form is on React Compiler's incompatible-library list.
  // TODO: drop this opt-out once React Compiler handles react-hook-form, and verify the form still tracks state correctly.
  "use no memo"

  const { i18n, t } = useLingui()
  const { control, inspection } = useBookOptimize()
  const { unreadableSources } = inspection.resolvedArchive
  const identifiers = useWatch({ control, name: "identifiers" })
  const targets = resolveMetadataTargets(inspection)
  const destinations = identifierDestinations(identifiers, targets)
  const droppedIdentifiers = hasWritableMetadataTarget(inspection)
    ? identifiers.filter(function isCompleteAndUnstorable(
        { scheme, value },
        index,
      ) {
        return (
          scheme.trim() !== "" &&
          value.trim() !== "" &&
          destinations[index]?.length === 0
        )
      })
    : []

  if (unreadableSources.length === 0 && droppedIdentifiers.length === 0)
    return null

  const opfLabel = i18n._(CONTAINER_LABELS.opf)
  const comicInfoLabel = i18n._(CONTAINER_LABELS.comicInfo)
  const droppedIdentifierList = droppedIdentifiers
    .map(function describeIdentifier({ scheme, value }) {
      return `${identifierSchemeLabel(scheme, i18n)} ${value}`
    })
    .join(", ")
  const droppedIdentifierCount = droppedIdentifiers.length

  return (
    <Stack spacing={1}>
      {unreadableSources.includes("opf") && (
        <Alert severity="warning" variant="standard">
          <Trans>
            This book&apos;s {opfLabel} could not be read, so none of its own
            identifiers could be recovered and nothing can be saved back to it.
            Editing it anyway would mean replacing it, which would cost the book
            everything the document holds beyond what oboku understands.
          </Trans>
        </Alert>
      )}
      {unreadableSources.includes("comicInfo") && (
        <Alert severity="warning" variant="standard">
          <Trans>
            This book&apos;s {comicInfoLabel} could not be read, so nothing can
            be saved back to it. Replacing it would lose whatever else it
            contained.
          </Trans>
        </Alert>
      )}
      {droppedIdentifiers.length > 0 && (
        <Alert severity="warning" variant="standard">
          {t`There is no writable ${opfLabel} in this book, and ${comicInfoLabel} has no field left for ${droppedIdentifierList}. ${plural(
            droppedIdentifierCount,
            { one: "Saving will drop it.", other: "Saving will drop them." },
          )}`}
        </Alert>
      )}
    </Stack>
  )
})
