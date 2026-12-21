import { useLingui } from "@lingui/react/macro"
import { memo } from "react"
import { type PathParam, useParams } from "react-router"
import { useGoBackOrReplaceWith } from "../navigation/goBackOrReplaceWith"
import { TopBarNavigation } from "../navigation/TopBarNavigation"
import type { ROUTES } from "../navigation/routes"
import { CONNECTOR_DETAILS, isSettingsConnectorType } from "./connectorDetails"
import { getPluginByType } from "../integrations/plugins/configure"
import { getSourceIntegrationPath } from "../integrations/plugins/sourceUrlSegment"
import { Page } from "../common/Page"

export const AddConnectorScreen = memo(function AddConnectorScreen() {
  const { type } =
    useParams<PathParam<typeof ROUTES.INTEGRATION_CONNECTORS_NEW>>()
  const { goBackOrReplaceWith } = useGoBackOrReplaceWith()
  const { t, i18n } = useLingui()

  if (!isSettingsConnectorType(type)) return null

  const label = i18n._(CONNECTOR_DETAILS[type].label)
  const { ConnectorForm } = getPluginByType(type)

  return (
    <Page>
      <TopBarNavigation title={t`${label}: New connector`} />
      <ConnectorForm
        onSubmitSuccess={() =>
          goBackOrReplaceWith(getSourceIntegrationPath(type))
        }
      />
    </Page>
  )
})
