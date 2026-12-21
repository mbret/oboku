import { plural } from "@lingui/core/macro"
import { useLingui } from "@lingui/react/macro"
import { useCallback, useState } from "react"
import { ListItemExternalLink } from "../../common/lists"
import {
  BarChartRounded,
  DataUsageRounded,
  GavelRounded,
  KeyRounded,
  LaunchRounded,
  LockOpenRounded,
  LockRounded,
  NewReleasesRounded,
  NotificationsRounded,
  SecurityRounded,
  SettingsRounded,
  StorageRounded,
} from "@mui/icons-material"
import { TopBarNavigation } from "../../navigation/TopBarNavigation"
import {
  Badge,
  ListItemIcon,
  ListItemText,
  ListItemButton,
} from "@mui/material"
import { useNavigate } from "react-router"
import { formatBytes, links } from "@oboku/shared"
import { usagePercentFormat } from "../../common/UsageProgress"
import { useStorageUse } from "../../settings/useStorageUse"
import { useSignOut } from "../../auth/useSignOut"
import {
  libraryStateSignal,
  selectIsLibraryUnlocked,
} from "../../library/books/states"
import { lockLibrary, unlockLibrary } from "../../library/libraryLock"
import { toggleDebug } from "../../debug"
import { useDatabase } from "../../rxdb"
import { isDebugEnabled } from "../../debug/isDebugEnabled.shared"
import { useSignalValue } from "reactjrx"
import { useActiveProfile } from "../../profiles"
import { useRemoveAllContents } from "../../settings/useRemoveAllContents"
import { showConfirmDialog } from "../../common/dialogs/presets"
import { countLocalOnlyDownloadedBooks } from "../../download/countLocalOnlyDownloadedBooks"
import { ROUTES } from "../../navigation/routes"
import { Page } from "../../common/Page"
import { useUnreadNotificationsCount } from "../../notifications/inbox/useUnreadNotificationsCount"
import { DeleteAccountDialog } from "../../auth/DeleteAccountDialog"
import { PageContainer } from "../../common/PageContainer"
import { PageSection } from "../../common/PageSection"
import { useProxiedDownloadQuota } from "../../quotas/useProxiedDownloadQuota"
import { InstallAppListItem } from "./InstallAppListItem"

export const ProfileScreen = () => {
  const { t, i18n } = useLingui()
  const navigate = useNavigate()
  const [isDeleteAccountDialogOpen, setIsDeleteAccountDialogOpen] =
    useState(false)
  const { quotaUsed, quota, usage } = useStorageUse({ intervalMs: 5000 })
  const { data: auth } = useActiveProfile()
  const isLibraryUnlocked = useSignalValue(
    libraryStateSignal,
    selectIsLibraryUnlocked,
  )
  const signOut = useSignOut()
  const { mutate: removeAllContents } = useRemoveAllContents()
  const { unreadCount } = useUnreadNotificationsCount()
  const { data: proxiedDownloadQuota } = useProxiedDownloadQuota()
  const { db } = useDatabase()

  const confirmThenSignOut = useCallback(
    async function confirmThenSignOut() {
      const localOnlyBookCount = db
        ? await countLocalOnlyDownloadedBooks(db)
        : 0

      const signOutWarning = t`Signing out erases everything downloaded on this device.`
      const lostBooksWarning = t`${plural(localOnlyBookCount, {
        one: "# book you added directly from this device has no cloud copy and will be permanently lost.",
        other:
          "# books you added directly from this device have no cloud copy and will be permanently lost.",
      })}`
      const hasLocalOnlyBooks = localOnlyBookCount > 0

      const confirmed = await showConfirmDialog({
        title: t`Sign out?`,
        message: hasLocalOnlyBooks
          ? `${signOutWarning} ${lostBooksWarning}`
          : signOutWarning,
        cancelTitle: t`Cancel`,
        actions: [{ title: t`Sign out`, variant: "contained" }],
      })

      if (!confirmed) return

      signOut()
    },
    [db, signOut, t],
  )

  const locales = i18n.locales ?? i18n.locale
  const usedStorage = formatBytes(usage, locales)
  const usedStoragePercent = i18n.number(quotaUsed, usagePercentFormat)
  const storageQuota = formatBytes(quota, locales)
  const usedDownloads = formatBytes(
    proxiedDownloadQuota?.userUsedBytes,
    locales,
  )
  const downloadQuota = formatBytes(
    proxiedDownloadQuota?.userQuotaBytes,
    locales,
  )

  return (
    <Page bottomGutter={false}>
      <TopBarNavigation title={t`Profile`} showBack={false} />
      <PageContainer disableGutters>
        <PageSection title={t`Account`}>
          <ListItemButton onClick={confirmThenSignOut}>
            <ListItemText primary={t`Sign out`} secondary={auth?.email} />
          </ListItemButton>
          <ListItemButton
            onClick={() => {
              if (isLibraryUnlocked) {
                lockLibrary()
              } else {
                unlockLibrary()
              }
            }}
          >
            <ListItemText
              primary={
                isLibraryUnlocked
                  ? t`Protected contents are visible`
                  : t`Protected contents are hidden`
              }
              secondary={
                isLibraryUnlocked ? t`Click to lock` : t`Click to unlock`
              }
            />
            {isLibraryUnlocked && <LockOpenRounded color="action" />}
            {!isLibraryUnlocked && <LockRounded color="action" />}
          </ListItemButton>
          <ListItemButton
            onClick={() => {
              navigate(ROUTES.NOTIFICATIONS)
            }}
          >
            <ListItemIcon>
              <Badge badgeContent={unreadCount} color="error">
                <NotificationsRounded />
              </Badge>
            </ListItemIcon>
            <ListItemText
              primary={t`Notifications`}
              secondary={
                unreadCount > 0
                  ? t`${plural(unreadCount, { one: "# unread", other: "# unread" })}`
                  : t`Inbox`
              }
            />
          </ListItemButton>
          <ListItemButton
            onClick={() => {
              navigate(ROUTES.SECURITY)
            }}
          >
            <ListItemIcon>
              <SecurityRounded />
            </ListItemIcon>
            <ListItemText primary={t`Security`} />
          </ListItemButton>
          <ListItemButton
            onClick={() => {
              navigate(ROUTES.SECRETS)
            }}
          >
            <ListItemIcon>
              <KeyRounded />
            </ListItemIcon>
            <ListItemText primary={t`Secrets`} />
          </ListItemButton>
          <ListItemButton
            onClick={() => {
              navigate(ROUTES.STATISTICS)
            }}
          >
            <ListItemIcon>
              <BarChartRounded />
            </ListItemIcon>
            <ListItemText primary={t`Statistics`} />
          </ListItemButton>
          <ListItemButton
            onClick={function openQuotas() {
              navigate(ROUTES.QUOTAS)
            }}
          >
            <ListItemIcon>
              <DataUsageRounded />
            </ListItemIcon>
            <ListItemText
              primary={t`Quotas`}
              secondary={
                proxiedDownloadQuota &&
                t`Downloads: ${usedDownloads} used of ${downloadQuota} this month`
              }
            />
          </ListItemButton>
        </PageSection>
        <PageSection title={t`Device`}>
          <ListItemButton
            onClick={() => {
              navigate(ROUTES.SETTINGS)
            }}
          >
            <ListItemIcon>
              <SettingsRounded />
            </ListItemIcon>
            <ListItemText primary={t`Device settings`} />
          </ListItemButton>
          <ListItemButton
            onClick={() => {
              navigate(ROUTES.MANAGE_STORAGE)
            }}
          >
            <ListItemIcon>
              <StorageRounded />
            </ListItemIcon>
            <ListItemText
              primary={t`Storage`}
              secondary={t`${usedStorage} (${usedStoragePercent}) used of ${storageQuota}`}
            />
          </ListItemButton>
          <InstallAppListItem />
        </PageSection>
        <PageSection title={t`Information`}>
          <ListItemExternalLink
            href={links.documentationSupport}
            icon={<LaunchRounded />}
            primary={t`Support`}
          />
          <ListItemExternalLink
            href={links.documentation}
            icon={<LaunchRounded />}
            primary={t`Documentation`}
          />
          <ListItemExternalLink
            href={links.privacyPolicy}
            icon={<GavelRounded />}
            primary={t`Privacy Policy`}
          />
          <ListItemExternalLink
            href={links.changelog}
            icon={<NewReleasesRounded />}
            primary={t`App Version`}
            secondary={__APP_VERSION__}
          />
        </PageSection>
        <PageSection title={t`Developer options`}>
          <ListItemButton onClick={toggleDebug}>
            <ListItemText
              primary={
                isDebugEnabled() ? t`Disable debug mode` : t`Enable debug mode`
              }
            />
          </ListItemButton>
        </PageSection>
        <PageSection title={t`Danger zone`} tone="danger">
          <ListItemButton
            onClick={() => {
              removeAllContents()
            }}
          >
            <ListItemText
              primary={t`Reset account`}
              secondary={t`Remove all contents from your account`}
            />
          </ListItemButton>
          <ListItemButton onClick={() => setIsDeleteAccountDialogOpen(true)}>
            <ListItemText primary={t`Delete my account`} />
          </ListItemButton>
        </PageSection>
      </PageContainer>
      <DeleteAccountDialog
        open={isDeleteAccountDialogOpen}
        onClose={() => setIsDeleteAccountDialogOpen(false)}
      />
    </Page>
  )
}
