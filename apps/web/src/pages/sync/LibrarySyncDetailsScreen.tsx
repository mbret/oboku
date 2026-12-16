import type { LibrarySyncDocTypeFor, SourceType } from "@oboku/shared"
import {
  Alert,
  Button,
  ListItemButton,
  ListItemText,
  Stack,
  styled,
} from "@mui/material"
import { memo } from "react"
import { TopBarNavigation } from "../../navigation/TopBarNavigation"
import type { ROUTES } from "../../navigation/routes"
import { type PathParam, useParams } from "react-router"
import { useLibrarySync } from "../../librarySyncs/useLibrarySync"
import { notify } from "../../notifications/toasts"
import { useLibrarySyncIncrementalModify } from "../../librarySyncs/useLibrarySyncIncrementalModify"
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
    const { id } = useParams<PathParam<typeof ROUTES.LIBRARY_SYNC_DETAILS>>()
    const { data: librarySync } = useLibrarySync(id)
    const { goBackOrReplaceWith } = useGoBackOrReplaceWith()
    const { mutateAsync: modifyLibrarySync } = useLibrarySyncIncrementalModify()
    const label = useLibrarySyncLabel(librarySync)
    const { mutate: syncLibrarySync } = useSynchronizeLibrarySync()
    const { mutate: removeLibrarySync } = useRemoveLibrarySync()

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
          <SyncStatusAlert
            severity={librarySync?.lastSyncErrorCode ? "error" : "info"}
          >
            {librarySync?.syncStatus === "fetching"
              ? "Synchronizing. Wait for the sync to finish before you add books from this source. If you add one now, the sync can add it a second time."
              : librarySync?.lastSyncErrorCode
                ? `Last sync did not succeed. ${errorToMessage(librarySync.lastSyncErrorCode, { sourceName: getPluginByType(librarySync.type).name })}`
                : `Last synced on ${new Date(librarySync?.lastSyncedAt ?? 0).toLocaleString()}`}
          </SyncStatusAlert>
        </PageContainer>
        <PageContainer disableGutters>
          {librarySync &&
            renderLibrarySyncForm({
              librarySync,
              onSubmit: handleSubmit,
              submitLabel: "Save",
            })}
          <SynchronizeButtonStack>
            <Button
              variant="outlined"
              onClick={() => id && syncLibrarySync(id)}
            >
              Sync now
            </Button>
          </SynchronizeButtonStack>
          <PageSection title="Danger zone" tone="danger">
            <ListItemButton onClick={removeLibrarySyncThenGoBack}>
              <ListItemText primary="Delete this sync" />
            </ListItemButton>
          </PageSection>
        </PageContainer>
      </Page>
    )
  },
)
