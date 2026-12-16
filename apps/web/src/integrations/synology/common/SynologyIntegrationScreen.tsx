import { DeleteRounded } from "@mui/icons-material"
import {
  Box,
  IconButton,
  ListItem,
  ListItemText,
  Stack,
  Typography,
} from "@mui/material"
import { useSignalValue } from "reactjrx"
import { ConnectorInfoSection } from "../../../connectors/ConnectorInfoSection"
import { useConnector } from "../../../connectors/useConnector"
import {
  SYNOLOGY_SESSION_MAX_AGE_MS,
  type SynologyConnectorType,
  type SynologySessionSignal,
} from "./useRequestSynologySession"
import { Page } from "../../../common/Page"
import { PageContainer } from "../../../common/PageContainer"
import { PageSection } from "../../../common/PageSection"
import { TopBarNavigation } from "../../../navigation/TopBarNavigation"

const SESSION_MAX_AGE_MINUTES = SYNOLOGY_SESSION_MAX_AGE_MS / (60 * 1000)

type SynologyIntegrationScreenProps = {
  connectorType: SynologyConnectorType
  sessionSignal: SynologySessionSignal
  title: string
}

const CurrentSessionSection = ({
  connectorType,
  sessionSignal,
}: Omit<SynologyIntegrationScreenProps, "title">) => {
  const session = useSignalValue(sessionSignal)
  const { data: connector } = useConnector({
    id: session?.connectorId,
    type: connectorType,
  })

  if (!session) {
    return (
      <ListItem>
        <ListItemText
          primary="No active session"
          secondary="A session is created when you use a connector (e.g. upload or browse)."
        />
      </ListItem>
    )
  }

  const createdAt = session.createdAt
    ? new Date(session.createdAt).toLocaleString()
    : "—"
  const primary = `${connector?.url ?? session.auth.baseUrl} (${connector?.username ?? session.auth.username}@********)`

  return (
    <ListItem
      secondaryAction={
        <IconButton
          edge="end"
          aria-label="Clear session"
          onClick={function clearSession() {
            sessionSignal.update(undefined)
          }}
        >
          <DeleteRounded />
        </IconButton>
      }
    >
      <ListItemText
        primary={primary}
        secondary={
          <Stack component="span" spacing={0.5}>
            <Typography
              component="span"
              variant="body2"
              sx={{
                display: "block",
              }}
            >
              Created at: {createdAt}
            </Typography>
            <Typography
              component="span"
              variant="body2"
              sx={{
                display: "block",
              }}
            >
              Expiration: Refreshed after {SESSION_MAX_AGE_MINUTES} minutes or
              sooner if the NAS rejects the session
            </Typography>
          </Stack>
        }
      />
    </ListItem>
  )
}

/** The integration screen of a Synology source: its current session and its connectors. */
export function SynologyIntegrationScreen({
  connectorType,
  sessionSignal,
  title,
}: SynologyIntegrationScreenProps) {
  return (
    <Page bottomGutter={false}>
      <TopBarNavigation title={title} showBack />
      <PageContainer disableGutters>
        <Box
          sx={{
            display: "flex",
            flexDirection: "column",
          }}
        >
          <Typography
            variant="subtitle2"
            sx={{
              color: "text.secondary",
              px: 2,
              pt: 2,
            }}
          >
            Current session
          </Typography>
          <PageSection>
            <CurrentSessionSection
              connectorType={connectorType}
              sessionSignal={sessionSignal}
            />
          </PageSection>
          <ConnectorInfoSection connectorType={connectorType} />
        </Box>
      </PageContainer>
    </Page>
  )
}
