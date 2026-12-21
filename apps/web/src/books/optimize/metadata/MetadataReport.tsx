import type { I18n } from "@lingui/core"
import { msg } from "@lingui/core/macro"
import { useLingui } from "@lingui/react/macro"
import type { ResolvedArchiveSourceKind } from "@prose-reader/archive-reader"
import { memo } from "react"
import { useBookOptimize } from "../BookOptimizeProvider"
import { Report, ReportRow } from "../Report"
import type { ResolvedBookArchive } from "../useFileInspection"
import { CONTAINER_LABELS } from "./identifiers/containers"
import { resolveMetadataFixerFormValues } from "./identifiers/resolveMetadataFixerFormValues"
import { identifierSchemeLabel } from "./identifiers/schemes"

const containerValue = (
  kind: ResolvedArchiveSourceKind,
  { sources, unreadableSources }: ResolvedBookArchive,
  i18n: I18n,
): string => {
  if (sources[kind] !== undefined) return i18n._(msg`Found`)

  return unreadableSources.includes(kind)
    ? i18n._(msg`Found, unreadable`)
    : i18n._(msg`Not found`)
}

export const MetadataReport = memo(function MetadataReport() {
  const { i18n, t } = useLingui()
  const { inspection } = useBookOptimize()
  const { resolvedArchive } = inspection
  const { identifiers } = resolveMetadataFixerFormValues(inspection)

  return (
    <Report title={t`Metadata report`}>
      <ReportRow
        label={i18n._(CONTAINER_LABELS.comicInfo)}
        value={containerValue("comicInfo", resolvedArchive, i18n)}
      />
      <ReportRow
        label={i18n._(CONTAINER_LABELS.opf)}
        value={containerValue("opf", resolvedArchive, i18n)}
      />
      {identifiers.length === 0 ? (
        <ReportRow label={t`Identifiers`} value="—" />
      ) : (
        identifiers.map(function renderIdentifier({ scheme, value }) {
          return (
            <ReportRow
              key={`${scheme}:${value}`}
              label={identifierSchemeLabel(scheme, i18n)}
              value={value}
            />
          )
        })
      )}
    </Report>
  )
})
