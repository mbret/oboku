import { Trans, useLingui } from "@lingui/react/macro"
import { memo, useState } from "react"
import {
  Link,
  Button,
  ListItemText,
  ListItemIcon,
  Typography,
  Box,
  ListItemButton,
  IconButton,
  Stack,
} from "@mui/material"
import { Alert } from "@mui/material"
import { LibrarySyncsAddDrawer } from "../../librarySyncs/LibrarySyncsAddDrawer"
import { LibrarySyncActionsDrawer } from "../../librarySyncs/LibrarySyncActionsDrawer"
import {
  Error as ErrorIcon,
  LockRounded,
  MoreVertOutlined,
  Warning as WarningIcon,
} from "@mui/icons-material"
import { type LibrarySyncDocType, links } from "@oboku/shared"
import { plugins } from "../../integrations/plugins/configure"
import { toSourceUrlSegment } from "../../integrations/plugins/sourceUrlSegment"
import { errorToMessage } from "../../errors/ErrorMessage"
import { useLibrarySyncs } from "../../librarySyncs/useLibrarySyncs"
import { generatePath, useNavigate, Link as RouterLink } from "react-router"
import { ROUTES } from "../../navigation/routes"
import type { DeepReadonly } from "rxdb"
import { librarySyncWarningToMessage } from "../../librarySyncs/librarySyncWarningToMessage"
import { useLibrarySyncLabel } from "../../librarySyncs/useLibrarySyncLabel"
import { PageContainer } from "../../common/PageContainer"
import { PageSection } from "../../common/PageSection"
import { Page } from "../../common/Page"

export const LibrarySyncsListScreen = memo(function LibrarySyncsListScreen() {
  const { t, i18n } = useLingui()
  const [isDrawerOpened, setIsDrawerOpened] = useState(false)
  const [isActionsDrawerOpenWith, setIsActionsDrawerOpenWith] = useState<
    string | undefined
  >(undefined)
  const { data: librarySyncs } = useLibrarySyncs()
  const navigate = useNavigate()

  return (
    <>
      <Page bottomGutter={false}>
        <PageContainer>
          <Stack
            sx={{
              gap: 1,
              mt: 2,
            }}
          >
            <Alert severity="info">
              <Trans>
                Keep your library up to date with the books of a source, such as
                a shared Google Drive folder.{" "}
                <Link href={links.documentationLibrarySyncs} target="_blank">
                  Learn more
                </Link>
              </Trans>
            </Alert>
            <Button
              variant="outlined"
              color="primary"
              onClick={() => setIsDrawerOpened(true)}
            >
              <Trans>Add a sync</Trans>
            </Button>
          </Stack>
        </PageContainer>
        <PageContainer disableGutters>
          <PageSection>
            {librarySyncs?.map((librarySync) => {
              const plugin = plugins.find(
                (plugin) => plugin.type === librarySync.type,
              )
              const lastSyncErrorMessage = librarySync.lastSyncErrorCode
                ? errorToMessage(librarySync.lastSyncErrorCode, {
                    i18n,
                    sourceName: plugin?.name,
                  })
                : undefined
              const lastSyncWarningMessage = librarySync.lastSyncWarningCode
                ? librarySyncWarningToMessage(librarySync.lastSyncWarningCode, {
                    i18n,
                  })
                : undefined
              const lastSyncedDate = librarySync.lastSyncedAt
                ? new Date(librarySync.lastSyncedAt).toLocaleDateString()
                : undefined

              return (
                <ListItemButton
                  key={librarySync._id}
                  component={RouterLink}
                  to={generatePath(ROUTES.LIBRARY_SYNC_DETAILS, {
                    id: librarySync._id,
                  })}
                >
                  {plugin && (
                    <ListItemIcon>
                      <plugin.Icon />
                    </ListItemIcon>
                  )}
                  <ListItemText
                    primary={<LibrarySyncLabel librarySync={librarySync} />}
                    secondary={
                      librarySync?.syncStatus === "fetching" ? (
                        t`Syncing... Wait for the sync to finish before you add books from this source.`
                      ) : lastSyncErrorMessage ? (
                        <LastSyncProblem Icon={ErrorIcon}>
                          {t`Sync did not succeed. ${lastSyncErrorMessage}`}
                        </LastSyncProblem>
                      ) : lastSyncWarningMessage ? (
                        <LastSyncProblem Icon={WarningIcon}>
                          {t`Last synced on ${lastSyncedDate}. ${lastSyncWarningMessage}`}
                        </LastSyncProblem>
                      ) : lastSyncedDate ? (
                        t`Last synced on ${lastSyncedDate}`
                      ) : (
                        t`Not synced yet`
                      )
                    }
                  />
                  <Stack
                    direction="row"
                    spacing={1}
                    sx={{
                      alignItems: "center",
                    }}
                  >
                    {librarySync?.isProtected && (
                      <LockRounded color="disabled" />
                    )}
                    <IconButton
                      aria-label={t`More actions`}
                      edge="end"
                      disableTouchRipple
                      onClick={(e) => {
                        e.preventDefault()
                        e.stopPropagation()
                        setIsActionsDrawerOpenWith(librarySync._id)
                      }}
                    >
                      <MoreVertOutlined />
                    </IconButton>
                  </Stack>
                </ListItemButton>
              )
            })}
          </PageSection>
        </PageContainer>
      </Page>
      <LibrarySyncsAddDrawer
        open={isDrawerOpened}
        onClose={(type) => {
          setIsDrawerOpened(false)
          const plugin = plugins.find((plugin) => type === plugin.type)

          if (plugin) {
            navigate(
              generatePath(ROUTES.SYNC_NEW_LIBRARY_SYNC, {
                type: toSourceUrlSegment(plugin.type),
              }),
            )
          }
        }}
      />
      <LibrarySyncActionsDrawer
        openWith={isActionsDrawerOpenWith}
        onClose={() => setIsActionsDrawerOpenWith(undefined)}
      />
    </>
  )
})

const LastSyncProblem = ({
  Icon,
  children,
}: {
  Icon: typeof ErrorIcon
  children: string
}) => (
  <Box component="span" sx={{ display: "flex", gap: 1 }}>
    <Icon fontSize="small" />
    <Typography variant="body2" component="span">
      {children}
    </Typography>
  </Box>
)

const LibrarySyncLabel = ({
  librarySync,
}: {
  librarySync: DeepReadonly<LibrarySyncDocType>
}) => {
  const label = useLibrarySyncLabel(librarySync)

  return <Typography noWrap>{label}</Typography>
}
