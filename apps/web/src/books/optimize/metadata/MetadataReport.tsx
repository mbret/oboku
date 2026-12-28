import type { MessageDescriptor } from "@lingui/core"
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
): MessageDescriptor => {
  if (sources[kind] !== undefined) return msg`Found`

  return unreadableSources.includes(kind)
    ? msg`Found, unreadable`
    : msg`Not found`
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
        value={i18n._(containerValue("comicInfo", resolvedArchive))}
      />
      <ReportRow
        label={t({
          message: "OPF package document",
          context: "name of a row",
        })}
        value={i18n._(containerValue("opf", resolvedArchive))}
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
