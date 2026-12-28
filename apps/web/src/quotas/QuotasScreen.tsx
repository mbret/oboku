import { Trans, useLingui } from "@lingui/react/macro"
import { GroupsRounded, PersonRounded } from "@mui/icons-material"
import {
  Link,
  ListItem,
  ListItemIcon,
  ListItemText,
  Typography,
} from "@mui/material"
import type { ReactNode } from "react"
import { Link as RouterLink } from "react-router"
import { FetchErrorAlert } from "../common/alerts/FetchErrorAlert"
import { LoadingAlert } from "../common/alerts/LoadingAlert"
import { UnavailableAlert } from "../common/alerts/UnavailableAlert"
import { Page } from "../common/Page"
import { PageContainer } from "../common/PageContainer"
import { PageSection } from "../common/PageSection"
import { UsageProgress } from "../common/UsageProgress"
import { ROUTES } from "../navigation/routes"
import { TopBarNavigation } from "../navigation/TopBarNavigation"
import { isQueryUnavailable } from "../queries/isQueryUnavailable"
import { useProxiedDownloadQuota } from "./useProxiedDownloadQuota"
import { formatDate } from "../i18n/format"

const resetDateFormat: Intl.DateTimeFormatOptions = {
  dateStyle: "long",
  timeZone: "UTC",
}

function QuotaUsageListItem({
  icon,
  primary,
  usedBytes,
  quotaBytes,
  caption,
}: {
  icon: ReactNode
  primary: string
  usedBytes: number
  quotaBytes: number
  caption?: string
}) {
  return (
    <ListItem>
      <ListItemIcon>{icon}</ListItemIcon>
      <ListItemText
        primary={primary}
        disableTypography
        secondary={
          <>
            <UsageProgress usedBytes={usedBytes} totalBytes={quotaBytes} />
            {caption && (
              <Typography variant="body2" color="textSecondary">
                {caption}
              </Typography>
            )}
          </>
        }
      />
    </ListItem>
  )
}

export function QuotasScreen() {
  const { t, i18n } = useLingui()
  const quotaQuery = useProxiedDownloadQuota()
  const { data: quota, isLoading, isError } = quotaQuery
  const isUnavailable = isQueryUnavailable(quotaQuery)
  const resetDate = quota && formatDate(quota.resetsAt, resetDateFormat, i18n)

  return (
    <Page>
      <TopBarNavigation title={t`Quotas`} showBack />
      <PageContainer disableGutters>
        <PageSection title={t`Download quotas`}>
          <ListItem>
            <ListItemText
              secondary={
                <Trans>
                  Books your reading apps download from your{" "}
                  <Link component={RouterLink} to={ROUTES.OPDS_SERVERS}>
                    OPDS servers
                  </Link>{" "}
                  pass through oboku's server, and so do books from connectors
                  and web addresses that use it as a proxy. They count towards
                  your monthly quota and towards the quota of all users.
                </Trans>
              }
            />
          </ListItem>
          {isLoading && (
            <ListItem>
              <LoadingAlert>
                <Trans>Loading download quotas…</Trans>
              </LoadingAlert>
            </ListItem>
          )}
          {isError && (
            <ListItem>
              <FetchErrorAlert>
                <Trans>
                  Something went wrong while loading the download quotas. Please
                  try again later.
                </Trans>
              </FetchErrorAlert>
            </ListItem>
          )}
          {isUnavailable && (
            <ListItem>
              <UnavailableAlert>
                <Trans>The download quotas can't be loaded right now.</Trans>
              </UnavailableAlert>
            </ListItem>
          )}
          {quota && (
            <>
              <QuotaUsageListItem
                icon={<PersonRounded />}
                primary={t`You`}
                usedBytes={quota.userUsedBytes}
                quotaBytes={quota.userQuotaBytes}
                caption={t`You can download up to this amount while the quota of all users lasts.`}
              />
              <QuotaUsageListItem
                icon={<GroupsRounded />}
                primary={t`All users`}
                usedBytes={quota.usedBytes}
                quotaBytes={quota.quotaBytes}
              />
              <ListItem>
                <ListItemText
                  secondary={t`Both quotas start over on ${resetDate}.`}
                />
              </ListItem>
            </>
          )}
        </PageSection>
      </PageContainer>
    </Page>
  )
}
