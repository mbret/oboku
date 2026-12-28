import type { MetadataIdentifier } from "@prose-reader/archive-reader"
import { useLingui } from "@lingui/react/macro"
import { identifierSchemeLabel } from "../../optimize/metadata/identifiers/schemes"
import { MetadataFieldRow } from "./MetadataFieldRow"

type Props = {
  identifiers: ReadonlyArray<MetadataIdentifier>
}

/** One row per identifier a provider states, labelled with its scheme. */
export const MetadataIdentifierRows = ({ identifiers }: Props) => {
  const { i18n, t } = useLingui()

  if (identifiers.length === 0) {
    return <MetadataFieldRow label={t`Identifiers`} value={undefined} />
  }

  return identifiers.map(function renderIdentifierRow(
    { scheme, value },
    index,
  ) {
    return (
      <MetadataFieldRow
        key={index}
        label={identifierSchemeLabel(scheme, i18n)}
        value={value}
      />
    )
  })
}
