import { plural } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import { useEffect, useMemo, useState } from "react"
import { TopBarNavigation } from "../../../navigation/TopBarNavigation"
import {
  ListItem,
  ListItemText,
  ListItemIcon,
  useTheme,
  Button,
  Divider,
  ListItemButton,
} from "@mui/material"
import { Page } from "../../../common/Page"
import {
  DeleteRounded,
  ImageRounded,
  StorageRounded,
} from "@mui/icons-material"
import { useStorageUse } from "../../../settings/useStorageUse"
import { BookList } from "../../../books/lists"
import { bookActionsDrawerOverlay } from "../../../books/drawer/BookActionsDrawer"
import { useHistoryOverlay } from "../../../navigation/historyOverlays"
import { useStoredFilesWithoutBook } from "../../../download/useStoredFilesWithoutBook"
import { useRemoveDownloadFile } from "../../../download/useRemoveDownloadFile"
import { formatBytes } from "@oboku/shared"
import Alert from "@mui/material/Alert"
import { Logger } from "../../../debug/logger.shared"
import { useRemoveCoversInCache } from "../../../covers/useRemoveCoversInCache"
import { useDownloadedBooks } from "../../../download/useDownloadedBooks"
import { useBooks } from "../../../books/states"
import { useRemoveAllDownloads } from "../../../settings/useRemoveAllDownloads"
import { StoragePersistenceListItem } from "./StoragePersistenceListItem"
import { PageContainer } from "../../../common/PageContainer"
import { PageSection } from "../../../common/PageSection"
import { UsageProgress } from "../../../common/UsageProgress"

const bookListStyle = { width: "100%" }

export const ManageStorageScreen = () => {
  const { t } = useLingui()
  const books = useDownloadedBooks()
  const bookIds = useMemo(() => books?.map((book) => book._id) ?? [], [books])
  const { data: visibleBooks } = useBooks()
  const visibleBookIds = useMemo(
    () => visibleBooks?.map((item) => item._id) ?? [],
    [visibleBooks],
  )
  const { quota, usage, covers, coversWeightBytes, refreshStorageEstimate } =
    useStorageUse()
  const { mutate: removeCoversInCache } = useRemoveCoversInCache()
  const { mutateAsync: removeDownloadFile } = useRemoveDownloadFile()
  const { data: fileIdsWithoutBook = [] } = useStoredFilesWithoutBook()
  const theme = useTheme()
  const bookIdsToDisplay = useMemo(
    () => bookIds.filter((id) => visibleBookIds?.includes(id)),
    [bookIds, visibleBookIds],
  )
  const hasDownloadToDelete =
    bookIdsToDisplay.length > 0 || fileIdsWithoutBook.length > 0
  const { mutate: removeAllDownloads } = useRemoveAllDownloads()
  const [scrollerEl, setScrollerEl] = useState<HTMLDivElement | null>(null)

  function removeFilesWithoutBook() {
    Promise.all(
      fileIdsWithoutBook.map((id) => removeDownloadFile({ bookId: id })),
    ).catch(Logger.error)
  }

  const { open: openBookActionsDrawer } = useHistoryOverlay(
    bookActionsDrawerOverlay,
  )

  function onItemClick(id: string) {
    openBookActionsDrawer({ bookId: id, actions: ["removeDownload"] })
  }

  useEffect(() => {
    void books

    refreshStorageEstimate()
  }, [books, refreshStorageEstimate])

  const coversWeight = formatBytes(coversWeightBytes)
  const cachedCoverCount = covers ?? 0

  return (
    <Page ref={setScrollerEl} bottomGutter={false}>
      <TopBarNavigation title={t`Manage storage`} />
      <PageContainer disableGutters>
        <PageSection>
          <ListItem>
            <ListItemIcon>
              <StorageRounded />
            </ListItemIcon>
            <ListItemText
              primary={t`Available storage`}
              disableTypography
              secondary={<UsageProgress usedBytes={usage} totalBytes={quota} />}
            />
          </ListItem>
          <StoragePersistenceListItem />
          <ListItemButton onClick={() => removeCoversInCache()}>
            <ListItemIcon>
              <ImageRounded />
            </ListItemIcon>
            <ListItemText
              primary={t`Delete all covers cached`}
              secondary={t`${plural(cachedCoverCount, { one: "# cover is cached", other: "# covers are cached" })} for a total of ${coversWeight}`}
            />
          </ListItemButton>
          {hasDownloadToDelete && (
            <ListItemButton
              onClick={() => removeAllDownloads({ fileIdsWithoutBook })}
            >
              <ListItemIcon>
                <DeleteRounded />
              </ListItemIcon>
              <ListItemText
                primary={t`Delete all downloads`}
                secondary={t`Local books will not be deleted`}
              />
            </ListItemButton>
          )}
        </PageSection>
      </PageContainer>
      {fileIdsWithoutBook.length > 0 && (
        <PageContainer>
          <Alert severity="warning" style={{ marginBottom: theme.spacing(0) }}>
            <div style={{ marginBottom: theme.spacing(1) }}>
              <Trans>
                It seems that you have some extra downloaded files not linked to
                your current library.
              </Trans>{" "}
              <Trans>
                Files that another account added from this device cannot be
                downloaded again.
              </Trans>
            </div>
            <Button
              variant="outlined"
              color="secondary"
              onClick={removeFilesWithoutBook}
            >
              <Trans>Remove to free up space</Trans>
            </Button>
          </Alert>
        </PageContainer>
      )}
      <PageContainer disableGutters>
        <Divider />
        <BookList
          viewMode={"list"}
          data={bookIdsToDisplay}
          density="dense"
          withDrawerActions={false}
          style={bookListStyle}
          customScrollParent={scrollerEl ?? undefined}
          onItemClick={onItemClick}
        />
      </PageContainer>
    </Page>
  )
}
