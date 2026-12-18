import type { FileMetadata, LegacyFileMetadata } from "@oboku/shared"
import type { DeepReadonlyObject } from "rxdb"
import { useLingui } from "@lingui/react/macro"
import { PageSection } from "../../../common/PageSection"
import {
  getBookMetadataEntryFields,
  getBookMetadataEntryIdentifiers,
} from "../../metadata/fields"
import { MetadataFieldRow } from "./MetadataFieldRow"
import { MetadataIdentifierRows } from "./MetadataIdentifierRows"
import { BOOK_METADATA_FIELD_LABELS as L } from "./fieldLabels"
import {
  coverConfidenceLabels,
  formatBookMetadataDate,
  formatList,
  formatSeriesList,
} from "./formatters"

type Props = {
  entry: DeepReadonlyObject<FileMetadata | LegacyFileMetadata> | undefined
}

export const FileProviderContent = ({ entry }: Props) => {
  const { t, i18n } = useLingui()
  const fields = entry ? getBookMetadataEntryFields(entry) : undefined
  const identifiers = entry ? getBookMetadataEntryIdentifiers(entry) : []
  const coverConfidence = fields?.coverConfidence

  return (
    <PageSection title={t`Fields`} dense>
      <MetadataFieldRow
        label={i18n._(L.title)}
        value={fields?.title?.toString()}
      />
      <MetadataFieldRow
        label={i18n._(L.authors)}
        value={formatList(fields?.authors)}
      />
      <MetadataFieldRow
        label={i18n._(L.description)}
        value={fields?.description}
      />
      <MetadataFieldRow label={i18n._(L.publisher)} value={fields?.publisher} />
      <MetadataFieldRow label={i18n._(L.rights)} value={fields?.rights} />
      <MetadataFieldRow
        label={i18n._(L.languages)}
        value={formatList(fields?.languages)}
      />
      <MetadataFieldRow
        label={i18n._(L.date)}
        value={formatBookMetadataDate(fields?.date)}
      />
      <MetadataFieldRow
        label={i18n._(L.subjects)}
        value={formatList(fields?.subjects)}
      />
      <MetadataFieldRow label={i18n._(L.coverLink)} value={fields?.coverLink} />
      <MetadataFieldRow
        label={i18n._(L.coverConfidence)}
        value={
          coverConfidence && i18n._(coverConfidenceLabels[coverConfidence])
        }
      />
      <MetadataFieldRow
        label={i18n._(L.pageCount)}
        value={
          fields?.pageCount !== undefined ? `${fields.pageCount}` : undefined
        }
      />
      <MetadataFieldRow
        label={i18n._(L.contentType)}
        value={fields?.contentType}
      />
      <MetadataFieldRow
        label={i18n._(L.series)}
        value={formatSeriesList(fields?.series, t`Unnamed series`)}
      />
      <MetadataIdentifierRows identifiers={identifiers} />
    </PageSection>
  )
}
