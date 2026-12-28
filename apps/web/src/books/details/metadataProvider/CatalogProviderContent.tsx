import { Link } from "@mui/material"
import type {
  CatalogMetadata,
  LegacyGoogleBookApiMetadata,
} from "@oboku/shared"
import type { DeepReadonlyObject } from "rxdb"
import { Trans, useLingui } from "@lingui/react/macro"
import { PageSection } from "../../../common/PageSection"
import {
  getBookMetadataEntryFields,
  getBookMetadataEntryIdentifiers,
} from "../../metadata/fields"
import { getCatalogProviderName } from "../../metadata/providers"
import { MetadataFieldRow } from "./MetadataFieldRow"
import { MetadataIdentifierRows } from "./MetadataIdentifierRows"
import { BOOK_METADATA_FIELD_LABELS as L } from "./fieldLabels"
import { formatBookMetadataDate, formatList } from "./formatters"
import { formatDate, formatNumber } from "../../../i18n/format"

const checkedDateFormat: Intl.DateTimeFormatOptions = { dateStyle: "medium" }

type Props = {
  entry:
    | DeepReadonlyObject<CatalogMetadata | LegacyGoogleBookApiMetadata>
    | undefined
}

/** Read-only content of the catalog record matched to the book. */
export const CatalogProviderContent = ({ entry }: Props) => {
  const { t, i18n } = useLingui()
  const fields = entry ? getBookMetadataEntryFields(entry) : undefined
  const identifiers = entry ? getBookMetadataEntryIdentifiers(entry) : []
  const catalogName = entry ? getCatalogProviderName(entry) : undefined
  const catalogMatch = entry?.type === "catalog" ? entry : undefined
  const recordUrl = catalogMatch?.url
  const checkedAt = catalogMatch?.checkedAt

  return (
    <PageSection title={t`Fields`} dense>
      <MetadataFieldRow
        label={t`Catalog`}
        value={
          recordUrl ? (
            <Link
              href={recordUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={recordUrl}
            >
              {catalogName}
            </Link>
          ) : (
            catalogName
          )
        }
      />
      {checkedAt !== undefined && (
        <MetadataFieldRow
          label={t`Checked on`}
          value={formatDate(checkedAt, checkedDateFormat, i18n)}
        />
      )}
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
      <MetadataFieldRow
        label={i18n._(L.rating)}
        value={
          fields?.rating !== undefined
            ? formatNumber(fields.rating, {}, i18n)
            : undefined
        }
      />
      <MetadataFieldRow
        label={i18n._(L.coverLink)}
        value={
          fields?.coverLink ? (
            <Link
              href={fields.coverLink}
              target="_blank"
              rel="noopener noreferrer"
              title={fields.coverLink}
            >
              <Trans>Open image</Trans>
            </Link>
          ) : undefined
        }
      />
      <MetadataFieldRow
        label={i18n._(L.pageCount)}
        value={
          fields?.pageCount !== undefined ? `${fields.pageCount}` : undefined
        }
      />
      <MetadataFieldRow
        label={i18n._(L.date)}
        value={formatBookMetadataDate(fields?.date, i18n)}
      />
      <MetadataFieldRow label={i18n._(L.publisher)} value={fields?.publisher} />
      <MetadataFieldRow
        label={i18n._(L.languages)}
        value={formatList(fields?.languages)}
      />
      <MetadataFieldRow
        label={i18n._(L.subjects)}
        value={formatList(fields?.subjects)}
      />
      <MetadataIdentifierRows identifiers={identifiers} />
    </PageSection>
  )
}
