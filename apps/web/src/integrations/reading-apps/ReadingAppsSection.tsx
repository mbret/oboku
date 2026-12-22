import type { I18n } from "@lingui/core"
import { msg } from "@lingui/core/macro"
import { useLingui } from "@lingui/react/macro"
import { CloudSyncRounded, DnsRounded, SyncRounded } from "@mui/icons-material"
import type {
  KoreaderSyncConnectionGetResponse,
  KoreaderSyncServerGetResponse,
} from "@oboku/shared"
import { ListItemLink } from "../../common/lists"
import { PageSection } from "../../common/PageSection"
import { useConfig } from "../../config/useConfig"
import { ROUTES } from "../../navigation/routes"
import { SendToKindleListItem } from "../kindle/SendToKindleListItem"
import { useKoreaderSyncConnection } from "../koreader/client/useKoreaderSyncConnection"
import { useKoreaderSyncServer } from "../koreader/server/useKoreaderSyncServer"

const describeKoreaderSyncServer = (
  i18n: I18n,
  koreaderSyncServer?: KoreaderSyncServerGetResponse,
) => {
  const purpose = i18n._(
    msg`Let KOReader, Readest, CrossPoint… sync their reading position through oboku`,
  )

  if (!koreaderSyncServer) return purpose

  return koreaderSyncServer.passwordCreatedAt
    ? i18n._(msg({ message: "On", context: "KOReader sync server state" }))
    : i18n._(msg`Off · ${purpose}`)
}

const describeKoreaderSyncConnection = (
  i18n: I18n,
  response?: KoreaderSyncConnectionGetResponse,
) => {
  const serverUrl = response?.connection?.serverUrl

  return serverUrl
    ? i18n._(msg`Syncing with ${serverUrl}`)
    : i18n._(msg`Sync oboku's reading position through a KOReader sync server`)
}

export function ReadingAppsSection() {
  const { t, i18n } = useLingui()
  const { data: koreaderSyncServer } = useKoreaderSyncServer()
  const { data: koreaderSyncConnection } = useKoreaderSyncConnection()
  const { data: config } = useConfig()

  return (
    <PageSection title={t`Reading apps`}>
      <ListItemLink
        to={ROUTES.OPDS_SERVERS}
        icon={<DnsRounded />}
        primary={t`OPDS servers`}
        secondary={t`Let KOReader and other reading apps browse your library`}
      />
      <ListItemLink
        to={ROUTES.KOREADER_SYNC_SERVER}
        icon={<SyncRounded />}
        primary={t`KOReader sync server`}
        secondary={describeKoreaderSyncServer(i18n, koreaderSyncServer)}
      />
      <ListItemLink
        to={ROUTES.KOREADER_PROGRESS_SYNC}
        icon={<CloudSyncRounded />}
        primary={t`KOReader progress sync`}
        secondary={describeKoreaderSyncConnection(i18n, koreaderSyncConnection)}
      />
      {config?.FEATURE_SEND_TO_KINDLE_ENABLED && <SendToKindleListItem />}
    </PageSection>
  )
}
