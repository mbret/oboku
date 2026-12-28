import { ListItem, ListItemIcon, ListItemText, Switch } from "@mui/material"
import { FileDownloadOutlined } from "@mui/icons-material"
import { useLingui } from "@lingui/react/macro"
import { memo } from "react"
import type { MetadataFileDownloadOverride } from "@oboku/shared"
import { PageSection } from "../../common/PageSection"

type Props = {
  fileDownloadOverride: MetadataFileDownloadOverride
  onFileDownloadChange: (next: MetadataFileDownloadOverride) => void
}

/**
 * Library-sync-only pane that controls the default `metadataFileDownloadEnabled`
 * policy applied to NEW books detected during sync.
 *
 * Semantics: only "Disabled" actually overrides — the override is applied at
 * book creation time when the switch is off, otherwise newly-detected books
 * keep the system default. Existing books are never touched.
 */
export const LibrarySyncMetadataPolicyPane = memo(
  function LibrarySyncMetadataPolicyPane({
    fileDownloadOverride,
    onFileDownloadChange,
  }: Props) {
    const { t } = useLingui()
    const fileDownloadEnabled = fileDownloadOverride !== false

    return (
      <PageSection title={t`Metadata fetching`} dense>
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
            primary={t`File download for new books`}
            secondary={
              fileDownloadEnabled
                ? t`Default — Allow`
                : t({ message: "Disabled", context: "file download" })
            }
          />
        </ListItem>
      </PageSection>
    )
  },
)
