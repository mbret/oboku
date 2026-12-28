import { useLingui } from "@lingui/react/macro"
import { ListItemButton, ListItemText } from "@mui/material"
import { isConnectableConnectorType } from "@oboku/shared"
import { memo } from "react"
import { type PathParam, useParams } from "react-router"
import { showConfirmDialog } from "../common/dialogs/presets"
import { TopBarNavigation } from "../navigation/TopBarNavigation"
import { useGoBackOrReplaceWith } from "../navigation/goBackOrReplaceWith"
import type { ROUTES } from "../navigation/routes"
import { notify } from "../notifications/toasts"
import { useActiveProfileId } from "../profiles/active/activeProfileId"
import { CONNECTOR_DETAILS, isSettingsConnectorType } from "./connectorDetails"
import { useDeleteConnector } from "./useDeleteConnector"
import { getPluginByType } from "../integrations/plugins/configure"
import { getSourceIntegrationPath } from "../integrations/plugins/sourceUrlSegment"
import { Page } from "../common/Page"
import { PageSection } from "../common/PageSection"
import {
  ConnectorConnectionSection,
  DisconnectConnectorListItem,
} from "./connection/ConnectorConnectionSection"

export const EditConnectorScreen = memo(function EditConnectorScreen() {
  const { type, id = "-1" } =
    useParams<PathParam<typeof ROUTES.INTEGRATION_CONNECTORS_EDIT>>()
  const { goBackOrReplaceWith } = useGoBackOrReplaceWith()
  const activeProfileId = useActiveProfileId()
  const { mutate: deleteConnector } = useDeleteConnector()
  const { t, i18n } = useLingui()

  if (!isSettingsConnectorType(type)) return null

  const label = i18n._(CONNECTOR_DETAILS[type].label)
  const { ConnectorForm } = getPluginByType(type)

  const isConnectableConnector = isConnectableConnectorType(type)

  const confirmThenDeleteConnector = async () => {
    const confirmed = await showConfirmDialog({
      title: t`Delete this connector?`,
      message: isConnectableConnector
        ? t`If oboku's server keeps this connector's password, it forgets it once oboku reaches the server. To be sure, disconnect the connector first.`
        : undefined,
      actions: [{ title: t`Delete` }],
    })

    if (!confirmed) return

    deleteConnector(
      { id, type, profileId: activeProfileId },
      {
        onSuccess: function goBackToConnectorList() {
          notify("actionSuccess")
          goBackOrReplaceWith(getSourceIntegrationPath(type))
        },
      },
    )
  }

  return (
    <Page>
      <TopBarNavigation title={t`${label}: Edit connector`} />
      <ConnectorForm
        connectorId={id}
        onSubmitSuccess={() =>
          goBackOrReplaceWith(getSourceIntegrationPath(type))
        }
      >
        {isConnectableConnector && (
          <ConnectorConnectionSection connectorId={id} connectorType={type} />
        )}
        <PageSection title={t`Danger zone`} tone="danger">
          {isConnectableConnector && (
            <DisconnectConnectorListItem connectorId={id} />
          )}
          <ListItemButton onClick={confirmThenDeleteConnector}>
            <ListItemText primary={t`Delete this connector`} />
          </ListItemButton>
        </PageSection>
      </ConnectorForm>
    </Page>
  )
})
