import {
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  ListSubheader,
  Switch,
} from "@mui/material"
import { FileDownloadOutlined, RefreshRounded } from "@mui/icons-material"
import { memo } from "react"
import { Trans, useLingui } from "@lingui/react/macro"
import type {
  MetadataFetchOverride,
  MetadataFileDownloadOverride,
} from "@oboku/shared"
import { MetadataFetchPolicyListItem } from "../../metadata/MetadataFetchPolicyListItem"
import { formatDate } from "../../i18n/format"

const lastRefreshedDateFormat: Intl.DateTimeFormatOptions = {
  dateStyle: "medium",
}

type Props = {
  override: MetadataFetchOverride
  isProtected: boolean | undefined
  resolved: boolean | undefined
  onChange: (next: MetadataFetchOverride) => void
  fileDownloadOverride: MetadataFileDownloadOverride
  onFileDownloadChange: (next: MetadataFileDownloadOverride) => void
  onForceRefresh: () => void
  forceRefreshDisabled: boolean
  lastRefreshedAt: number | null
}

/**
 * Book-only pane grouping every metadata-fetch policy under a single
 * "Metadata fetching" subheader: the shared external-providers control
 * plus the book-only "file download during metadata refresh" toggle.
 *
 * Shelves use the leaner {@link MetadataFetchPolicyPane} since they
 * never trigger a file download.
 */
export const BookMetadataPolicyPane = memo(function BookMetadataPolicyPane({
  override,
  isProtected,
  resolved,
  onChange,
  fileDownloadOverride,
  onFileDownloadChange,
  onForceRefresh,
  forceRefreshDisabled,
  lastRefreshedAt,
}: Props) {
  const { t, i18n } = useLingui()
  const fileDownloadEnabled = fileDownloadOverride !== false
  const lastRefreshedDate =
    lastRefreshedAt === null
      ? null
      : formatDate(lastRefreshedAt, lastRefreshedDateFormat, i18n)

  return (
    <List
      dense
      subheader={
        <ListSubheader>
          <Trans>Metadata fetching</Trans>
        </ListSubheader>
      }
      disablePadding
    >
      <MetadataFetchPolicyListItem
        override={override}
        isProtected={isProtected}
        resolved={resolved}
        onChange={onChange}
      />
      <ListItem
        secondaryAction={
          <Switch
            edge="end"
            checked={fileDownloadEnabled}
            onChange={(_e, checked) =>
              onFileDownloadChange(checked ? null : false)
            }
          />
        }
      >
        <ListItemIcon>
          <FileDownloadOutlined />
        </ListItemIcon>
        <ListItemText
          primary={t`File download`}
          secondary={
            fileDownloadEnabled
              ? t`Allowed — the file may be downloaded to extract a cover and embedded metadata.`
              : t`Disabled — the file is never downloaded during a metadata refresh.`
          }
        />
      </ListItem>
      <ListItem disablePadding>
        <ListItemButton
          onClick={onForceRefresh}
          disabled={forceRefreshDisabled}
        >
          <ListItemIcon>
            <RefreshRounded />
          </ListItemIcon>
          <ListItemText
            primary={t`Force metadata refresh`}
            secondary={t`Bypass any eventual cache`}
          />
        </ListItemButton>
      </ListItem>
      {lastRefreshedDate !== null && (
        <ListItem>
          <ListItemText
            inset
            secondary={t`Last refreshed on ${lastRefreshedDate}`}
          />
        </ListItem>
      )}
    </List>
  )
})
