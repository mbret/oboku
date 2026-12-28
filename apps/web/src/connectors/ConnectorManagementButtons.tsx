import type { SettingsConnectorType } from "@oboku/shared"
import { Trans } from "@lingui/react/macro"
import { SettingsRounded } from "@mui/icons-material"
import { Button, Stack, type ButtonProps } from "@mui/material"
import { memo } from "react"
import { generatePath, useNavigate } from "react-router"
import { ROUTES } from "../navigation/routes"
import { getSourceIntegrationPath } from "../integrations/plugins/sourceUrlSegment"

export const ConnectorManagementButtons = memo(
  function ConnectorManagementButtons({
    connectorType,
    onNavigate,
    variant = "outlined",
    showNewButton = true,
  }: {
    connectorType: SettingsConnectorType
    onNavigate?: () => void
    variant?: ButtonProps["variant"]
    showNewButton?: boolean
  }) {
    const navigate = useNavigate()

    const handleManage = () => {
      onNavigate?.()
      navigate(getSourceIntegrationPath(connectorType))
    }

    const handleNew = () => {
      onNavigate?.()
      navigate(
        generatePath(ROUTES.INTEGRATION_CONNECTORS_NEW, {
          type: connectorType,
        }),
      )
    }

    return (
      <Stack
        direction="row"
        sx={{
          gap: 1,
        }}
      >
        <Button
          onClick={handleManage}
          startIcon={<SettingsRounded />}
          variant={variant}
        >
          <Trans>Manage connectors</Trans>
        </Button>
        {showNewButton && (
          <Button onClick={handleNew} variant={variant}>
            <Trans>New connector</Trans>
          </Button>
        )}
      </Stack>
    )
  },
)
