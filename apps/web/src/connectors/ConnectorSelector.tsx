import type {
  SettingsConnectorDocType,
  SettingsConnectorType,
} from "@oboku/shared"
import { Trans, useLingui } from "@lingui/react/macro"
import { Alert, MenuItem, TextField, type TextFieldProps } from "@mui/material"
import { memo } from "react"
import { CONNECTOR_DETAILS, toConnectorLabel } from "./connectorDetails"
import { useConnectors } from "./useConnectors"

export type ConnectorSelectorProps = Omit<
  TextFieldProps,
  "select" | "children"
> & {
  connectorType: SettingsConnectorType
  connectors?: SettingsConnectorDocType[]
}

export const ConnectorSelector = memo(function ConnectorSelector({
  connectorType,
  connectors: connectorsProp,
  ref: refProp,
  ...textFieldProps
}: ConnectorSelectorProps) {
  const { data: connectorsFromHook = [] } = useConnectors({
    type: connectorType,
  })
  const connectors = connectorsProp ?? connectorsFromHook
  const { t, i18n } = useLingui()
  const label = i18n._(CONNECTOR_DETAILS[connectorType].label)

  if (connectors.length === 0) {
    return (
      <Alert severity="warning">
        <Trans>
          No {label} connector is available yet. Create one before continuing.
        </Trans>
      </Alert>
    )
  }

  return (
    <TextField
      {...textFieldProps}
      fullWidth
      error={textFieldProps.error}
      inputRef={refProp}
      label={textFieldProps.label ?? t`Connector`}
      select
      value={
        typeof textFieldProps.value === "string"
          ? textFieldProps.value
          : (textFieldProps.value ?? "")
      }
    >
      {connectors.map((connector) => (
        <MenuItem key={connector.id} value={connector.id}>
          {toConnectorLabel(connector)}
        </MenuItem>
      ))}
    </TextField>
  )
})
