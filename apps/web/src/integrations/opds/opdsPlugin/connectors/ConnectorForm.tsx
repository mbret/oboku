import { Trans, useLingui } from "@lingui/react/macro"
import { Alert } from "@mui/material"
import { memo, type ReactNode } from "react"
import { ConnectorForm as GenericConnectorForm } from "../../../../connectors/ConnectorForm"
import { CatalogDownloadRequirements } from "../CatalogDownloadRequirements"

export const ConnectorForm = memo(function ConnectorForm({
  onSubmitSuccess,
  children,
  connectorId,
}: {
  onSubmitSuccess: () => void
  children?: ReactNode
  connectorId?: string
}) {
  const { t } = useLingui()

  return (
    <GenericConnectorForm
      connectorId={connectorId}
      connectorType="opds"
      onSubmitSuccess={onSubmitSuccess}
      urlHelperText={t`Your password goes to this address only, never to another server the catalog links to. Enter the address your catalog uses itself, such as https:// if it redirects there.`}
      topAlert={
        <Alert severity="info">
          <Trans>
            OPDS connectors store the address of your catalog server, your
            username, and a reference to a secret containing your password.
          </Trans>{" "}
          <CatalogDownloadRequirements />
        </Alert>
      }
    >
      {children}
    </GenericConnectorForm>
  )
})
