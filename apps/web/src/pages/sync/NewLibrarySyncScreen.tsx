import { useLingui } from "@lingui/react/macro"
import { memo } from "react"
import { TopBarNavigation } from "../../navigation/TopBarNavigation"
import { Navigate, type PathParam, useParams } from "react-router"
import { findPluginByUrlSegment } from "../../integrations/plugins/configure"
import { ROUTES } from "../../navigation/routes"
import { useGoBackOrReplaceWith } from "../../navigation/goBackOrReplaceWith"
import { useCreateLibrarySync } from "../../librarySyncs/useCreateLibrarySync"
import { notify } from "../../notifications/toasts"
import type { LibrarySyncSubmitPayload } from "../../integrations/plugins/types"
import { Page } from "../../common/Page"
import { PageContainer } from "../../common/PageContainer"

export const NewLibrarySyncScreen = memo(function NewLibrarySyncScreen() {
  const { t, i18n } = useLingui()
  const { type } = useParams<PathParam<typeof ROUTES.SYNC_NEW_LIBRARY_SYNC>>()
  const { goBackOrReplaceWith } = useGoBackOrReplaceWith()
  const plugin = findPluginByUrlSegment(type)
  const PluginForm = plugin?.LibrarySyncForm
  const { mutate: createLibrarySync } = useCreateLibrarySync()

  const handleSubmit = (payload: LibrarySyncSubmitPayload) => {
    if (!plugin?.type) return

    createLibrarySync(
      {
        type: plugin.type,
        ...payload,
      },
      {
        onSuccess: () => {
          notify("actionSuccess")
          goBackOrReplaceWith(ROUTES.SYNC_LIBRARY_SYNCS)
        },
      },
    )
  }

  if (!plugin) {
    return <Navigate to={ROUTES.SYNC_LIBRARY_SYNCS} replace />
  }

  const sourceName = i18n._(plugin.name)

  return (
    <Page>
      <TopBarNavigation title={t`New ${sourceName} library sync`} />
      <PageContainer disableGutters>
        {PluginForm && (
          <PluginForm onSubmit={handleSubmit} submitLabel={t`Confirm`} />
        )}
      </PageContainer>
    </Page>
  )
})
