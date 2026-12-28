import { useLingui } from "@lingui/react/macro"
import { ListItem, ListItemText, Switch } from "@mui/material"
import { isCatalogEnabled } from "@oboku/shared"
import { GOOGLE_BOOKS_PROVIDER_ID } from "@prose-reader/metadata-fetcher"
import {
  CATALOG_PROVIDER_IDS,
  getCatalogProviderNameById,
} from "../../books/metadata/providers"
import { PageSection } from "../../common/PageSection"
import { useConfig } from "../../config/useConfig"
import { useSettings } from "../../settings/useSettings"
import { useSetCatalogEnabled } from "./useSetCatalogEnabled"

/** The catalogs a metadata refresh asks for book details, each one on or off. */
export function CatalogsSection() {
  const { t } = useLingui()
  const { data: settings } = useSettings()
  const { data: config } = useConfig()
  const { mutate: setCatalogEnabled } = useSetCatalogEnabled()
  const catalogIdsTheServerAsks = CATALOG_PROVIDER_IDS.filter(
    function isCatalogTheServerAsks(id) {
      return (
        id !== GOOGLE_BOOKS_PROVIDER_ID ||
        !!config?.FEATURE_GOOGLE_BOOKS_ENABLED
      )
    },
  )

  return (
    <PageSection title={t`Catalogs`}>
      {catalogIdsTheServerAsks.map((id) => {
        const name = getCatalogProviderNameById(id)

        return (
          <ListItem
            key={id}
            secondaryAction={
              <Switch
                edge="end"
                slotProps={{ input: { "aria-label": name } }}
                checked={isCatalogEnabled(settings?.catalogs, id)}
                onChange={function toggleCatalog(_event, isEnabled) {
                  setCatalogEnabled({ id, isEnabled })
                }}
              />
            }
          >
            <ListItemText
              primary={name}
              secondary={t`Asked for book details when metadata is refreshed`}
            />
          </ListItem>
        )
      })}
    </PageSection>
  )
}
