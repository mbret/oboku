import { Trans } from "@lingui/react/macro"
import { LinkRounded } from "@mui/icons-material"
import {
  Alert,
  Box,
  Button,
  Link as MuiLink,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Stack,
  Typography,
} from "@mui/material"
import { memo, type ReactNode } from "react"
import { generatePath, Link as RouterLink, useNavigate } from "react-router"
import {
  isConnectableConnectorType,
  type SettingsConnectorDocType,
  type SettingsConnectorType,
} from "@oboku/shared"
import { ConnectorConnectionChip } from "./connection/ConnectorConnectionChip"
import { getConnectorUrl } from "./connectorDetails"
import { useConnector } from "./useConnector"
import { useConnectors } from "./useConnectors"
import { links } from "@oboku/shared"
import { PageSection } from "../common/PageSection"
import { ROUTES } from "../navigation/routes"

type RenderConnectorStatus = (connector: SettingsConnectorDocType) => ReactNode

const ConnectorListItem = memo(function ConnectorListItem({
  id,
  onClick,
  connectorType,
  renderConnectorStatus,
}: {
  id: string
  connectorType: SettingsConnectorType
  onClick: () => void
  renderConnectorStatus?: RenderConnectorStatus
}) {
  const { data: connector } = useConnector({ id, type: connectorType })
  const url = getConnectorUrl(connector)

  return (
    <ListItemButton onClick={onClick}>
      <ListItemIcon>
        <LinkRounded />
      </ListItemIcon>
      <ListItemText
        primary={url ?? connector?.username}
        secondary={url ? `${connector?.username}@********` : "********"}
      />
      {isConnectableConnectorType(connectorType) && (
        <ConnectorConnectionChip connectorId={id} />
      )}
      {connector && renderConnectorStatus?.(connector)}
    </ListItemButton>
  )
})

export const ConnectorInfoSection = memo(function ConnectorInfoSection({
  connectorType,
  maxConnectors,
  renderConnectorStatus,
}: {
  connectorType: SettingsConnectorType
  maxConnectors?: number
  renderConnectorStatus?: RenderConnectorStatus
}) {
  const { data: connectors } = useConnectors({ type: connectorType })
  const navigate = useNavigate()
  const connectorCount = connectors?.length ?? 0
  const canAdd = maxConnectors === undefined || connectorCount < maxConnectors
  const hasConnectors = connectorCount > 0

  return (
    <Box
      sx={{
        display: "flex",
        flex: 1,
        flexDirection: "column",
        overflow: "auto",
      }}
    >
      <Stack
        sx={{
          px: 2,
          pt: 2,
          gap: 1,
        }}
      >
        <Typography
          variant="subtitle2"
          sx={{
            color: "text.secondary",
          }}
        >
          <Trans>Connectors</Trans>
        </Typography>
        <Alert severity="info" variant="standard">
          <Trans>
            Learn more about connectors{" "}
            <MuiLink
              href={links.documentationConnectors}
              rel="noopener noreferrer"
              target="_blank"
            >
              here
            </MuiLink>
          </Trans>
        </Alert>
      </Stack>
      {canAdd && (
        <Box
          sx={{
            display: "flex",
            flexDirection: { xs: "column", sm: "row" },
            justifyContent: { sm: "flex-start" },
            mt: 2,
            px: 2,
          }}
        >
          <Button
            component={RouterLink}
            to={generatePath(ROUTES.INTEGRATION_CONNECTORS_NEW, {
              type: connectorType,
            })}
            variant="contained"
          >
            <Trans>Add a connector</Trans>
          </Button>
        </Box>
      )}
      {hasConnectors && (
        <PageSection>
          {connectors?.map((connector) => (
            <ConnectorListItem
              id={connector.id}
              key={connector.id}
              connectorType={connectorType}
              renderConnectorStatus={renderConnectorStatus}
              onClick={() => {
                navigate(
                  generatePath(ROUTES.INTEGRATION_CONNECTORS_EDIT, {
                    type: connectorType,
                    id: connector.id,
                  }),
                )
              }}
            />
          ))}
        </PageSection>
      )}
    </Box>
  )
})
