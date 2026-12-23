import type { LibrarySyncDocTypeFor, SourceType } from "@oboku/shared"
import {
  Alert,
  Button,
  ListItemButton,
  ListItemText,
  Stack,
  styled,
} from "@mui/material"
import { Trans, useLingui } from "@lingui/react/macro"
import { memo } from "react"
import { TopBarNavigation } from "../../navigation/TopBarNavigation"
import type { ROUTES } from "../../navigation/routes"
import { type PathParam, useParams } from "react-router"
import { useLibrarySync } from "../../librarySyncs/useLibrarySync"
import { notify } from "../../notifications/toasts"
import { useLibrarySyncIncrementalModify } from "../../librarySyncs/useLibrarySyncIncrementalModify"
import { librarySyncWarningToMessage } from "../../librarySyncs/librarySyncWarningToMessage"
import { useLibrarySyncLabel } from "../../librarySyncs/useLibrarySyncLabel"
import type {
  LibrarySyncFormInternalProps,
  LibrarySyncSubmitPayload,
} from "../../integrations/plugins/types"
import { useSynchronizeLibrarySync } from "../../librarySyncs/useSynchronizeLibrarySync"
import { useRemoveLibrarySync } from "../../librarySyncs/useRemoveLibrarySync"
import { NotFoundPage } from "../../common/NotFoundPage"
import { useGoBackOrReplaceWith } from "../../navigation/goBackOrReplaceWith"
import { Page } from "../../common/Page"
import { getPluginByType } from "../../integrations/plugins/configure"
import { PageContainer } from "../../common/PageContainer"
import { PageSection } from "../../common/PageSection"
import { errorToMessage } from "../../errors/ErrorMessage"

const SyncStatusAlert = styled(Alert)(function styleSyncStatusAlert({ theme }) {
  return {
    marginTop: theme.spacing(2),
  }
})

const SynchronizeButtonStack = styled(Stack)(
  function styleSynchronizeButtonStack({ theme }) {
    return {
      padding: theme.spacing(2),
    }
  },
)

function renderLibrarySyncForm<T extends SourceType>({
  librarySync,
  ...props
}: LibrarySyncFormInternalProps<LibrarySyncDocTypeFor<T>> & {
  librarySync: { readonly type: T }
}) {
  const PluginForm = getPluginByType<T>(librarySync.type).LibrarySyncForm

  return PluginForm ? <PluginForm {...props} librarySync={librarySync} /> : null
}

export const LibrarySyncDetailsScreen = memo(
  function LibrarySyncDetailsScreen() {
    const { t, i18n } = useLingui()
    const { id } = useParams<PathParam<typeof ROUTES.LIBRARY_SYNC_DETAILS>>()
    const { data: librarySync } = useLibrarySync(id)
    const { goBackOrReplaceWith } = useGoBackOrReplaceWith()
    const { mutateAsync: modifyLibrarySync } = useLibrarySyncIncrementalModify()
    const label = useLibrarySyncLabel(librarySync)
    const { mutate: syncLibrarySync } = useSynchronizeLibrarySync()
    const { mutate: removeLibrarySync } = useRemoveLibrarySync()
    const lastSyncErrorMessage = librarySync?.lastSyncErrorCode
      ? errorToMessage(librarySync.lastSyncErrorCode, {
          i18n,
          sourceName: getPluginByType(librarySync.type).name,
        })
      : undefined
    const lastSyncWarningMessage = librarySync?.lastSyncWarningCode
      ? librarySyncWarningToMessage(librarySync.lastSyncWarningCode, { i18n })
      : undefined
    const isSyncing = librarySync?.syncStatus === "fetching"
    const lastSyncedDate = new Date(
      librarySync?.lastSyncedAt ?? 0,
    ).toLocaleString()

    const handleSubmit = (payload: LibrarySyncSubmitPayload) => {
      modifyLibrarySync(
        {
          id: librarySync?._id ?? "",
          mutationFunction: (doc) =>
            ({
              ...doc,
              ...payload,
            }) as typeof doc,
        },
        {
          onSuccess: () => notify("actionSuccess"),
        },
      )
    }

    const removeLibrarySyncThenGoBack = () => {
      if (!id) return

      removeLibrarySync({ id }, { onSuccess: () => goBackOrReplaceWith() })
    }

    if (librarySync === null) return <NotFoundPage />

    return (
      <Page>
        <TopBarNavigation title={`${label}`} />
        <PageContainer>
          {isSyncing ? (
            <SyncStatusAlert severity="info">
              {t`Synchronizing. Wait for the sync to finish before you add books from this source. If you add one now, the sync can add it a second time.`}
            </SyncStatusAlert>
          ) : lastSyncErrorMessage ? (
            <SyncStatusAlert severity="error">
              {t`Last sync did not succeed. ${lastSyncErrorMessage}`}
            </SyncStatusAlert>
          ) : lastSyncWarningMessage ? (
            <SyncStatusAlert severity="warning">
              {t`Last synced on ${lastSyncedDate}. ${lastSyncWarningMessage}`}
            </SyncStatusAlert>
          ) : (
            <SyncStatusAlert severity="info">
              {t`Last synced on ${lastSyncedDate}`}
            </SyncStatusAlert>
          )}
        </PageContainer>
        <PageContainer disableGutters>
          {librarySync &&
            renderLibrarySyncForm({
              librarySync,
              onSubmit: handleSubmit,
              submitLabel: t`Save`,
            })}
          <SynchronizeButtonStack>
            <Button
              variant="outlined"
              onClick={() => id && syncLibrarySync(id)}
            >
              <Trans>Sync now</Trans>
            </Button>
          </SynchronizeButtonStack>
          <PageSection title={t`Danger zone`} tone="danger">
            <ListItemButton onClick={removeLibrarySyncThenGoBack}>
              <ListItemText primary={t`Delete this sync`} />
            </ListItemButton>
          </PageSection>
        </PageContainer>
      </Page>
    )
  },
)
