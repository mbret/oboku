import { ListItem, ListItemText } from "@mui/material"
import { type LinkMetadata, directives, formatBytes } from "@oboku/shared"
import { useMemo } from "react"
import type { I18n, MessageDescriptor } from "@lingui/core"
import { msg } from "@lingui/core/macro"
import { useLingui } from "@lingui/react/macro"
import type { DeepReadonlyObject } from "rxdb"
import { PageSection } from "../../../common/PageSection"
import { MetadataFieldRow } from "./MetadataFieldRow"
import { BOOK_METADATA_FIELD_LABELS } from "./fieldLabels"
import { shortDateTimeFormat } from "../../../common/date/dateTimeFormat"
import { formatDate } from "../../../i18n/format"

type Props = {
  metadata: DeepReadonlyObject<LinkMetadata> | undefined
}

type ParsedDirectives = ReturnType<typeof directives.extractDirectivesFromName>

/**
 * Directives that map onto a {@link BookMetadata} property. Behavior
 * directives (`metadataProviderOnly`, `ignoreMetadataFile`, `isWebtoon`,
 * etc.) are intentionally excluded — they belong on a dedicated
 * filename-directives screen, not on a metadata provider detail.
 */
type MetadataDirectiveKey = Extract<
  keyof ParsedDirectives,
  "isbn" | "googleVolumeId"
>

type DirectiveRow = {
  key: MetadataDirectiveKey
  label: MessageDescriptor
  value: string
}

const buildDirectiveRows = (
  parsed: ParsedDirectives | undefined,
): DirectiveRow[] => {
  if (!parsed) return []

  const rows: DirectiveRow[] = []
  if (parsed.isbn)
    rows.push({ key: "isbn", label: msg`ISBN`, value: parsed.isbn })
  if (parsed.googleVolumeId)
    rows.push({
      key: "googleVolumeId",
      label: msg`Google volume ID`,
      value: parsed.googleVolumeId,
    })

  return rows
}

/** A WebDAV server can send a date that `Date` cannot read: it shows as it came. */
const formatModifiedAt = (modifiedAt: string, i18n: I18n) => {
  const isDate = !Number.isNaN(Date.parse(modifiedAt))

  return isDate ? formatDate(modifiedAt, shortDateTimeFormat, i18n) : modifiedAt
}

const DirectivesSection = ({
  title,
}: {
  title: string | number | undefined
}) => {
  const { t, i18n } = useLingui()
  const parsed = useMemo(
    () =>
      title
        ? directives.extractDirectivesFromName(title.toString())
        : undefined,
    [title],
  )
  const rows = useMemo(() => buildDirectiveRows(parsed), [parsed])

  return (
    <PageSection title={t`Inferred from directives`} dense>
      <ListItem>
        <ListItemText
          secondary={
            rows.length
              ? t`Values parsed from directives embedded in the filename. Edit the file's name at its source to change them.`
              : t`No directives detected. Add directives like [oboku~isbn~123] to the filename to override or enrich metadata.`
          }
        />
      </ListItem>
      {rows.map((row) => (
        <ListItem key={row.key}>
          <ListItemText primary={i18n._(row.label)} secondary={row.value} />
        </ListItem>
      ))}
    </PageSection>
  )
}

/**
 * Link provider detail. Title is shown in two forms — raw (filename
 * verbatim, directives included) and cleaned — so the user sees what is
 * canonical vs. what other consumers display. Size is humanized.
 * Directive-derived metadata fields are exposed in their own section.
 */
export const LinkProviderContent = ({ metadata }: Props) => {
  const { t, i18n } = useLingui()
  const size = formatBytes(metadata?.size, i18n.locales ?? i18n.locale)
  const rawTitle = metadata?.title
  const cleanTitle = rawTitle
    ? directives.removeDirectiveFromString(rawTitle)
    : undefined

  return (
    <>
      <PageSection title={t`Fields`} dense>
        <MetadataFieldRow label={t`Title (raw)`} value={rawTitle} />
        <MetadataFieldRow
          label={i18n._(BOOK_METADATA_FIELD_LABELS.title)}
          value={cleanTitle}
        />
        <MetadataFieldRow
          label={i18n._(BOOK_METADATA_FIELD_LABELS.contentType)}
          value={metadata?.contentType}
        />
        <MetadataFieldRow
          label={i18n._(BOOK_METADATA_FIELD_LABELS.size)}
          value={size ?? metadata?.size}
        />
        <MetadataFieldRow
          label={i18n._(BOOK_METADATA_FIELD_LABELS.modifiedAt)}
          value={
            metadata?.modifiedAt && formatModifiedAt(metadata.modifiedAt, i18n)
          }
        />
      </PageSection>
      <DirectivesSection title={metadata?.title} />
    </>
  )
}
