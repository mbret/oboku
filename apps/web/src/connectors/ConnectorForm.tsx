import { Trans, useLingui } from "@lingui/react/macro"
import { memo, type ReactNode } from "react"
import { Button, Stack, styled } from "@mui/material"
import {
  type Control,
  Controller,
  type FieldPathByValue,
  useForm,
} from "react-hook-form"
import { useMutation$ } from "reactjrx"
import { from } from "rxjs"
import { CheckboxField } from "../common/forms/CheckboxField"
import { ControlledSecretSelect } from "../common/forms/ControlledSecretSelect"
import { ControlledTextField } from "../common/forms/ControlledTextField"
import { notify } from "../notifications/toasts"
import { isHttpUrl, type SettingsConnectorType } from "@oboku/shared"
import { TestConnection, type TestConnectionFn } from "./TestConnection"
import { useAddConnector } from "./useAddConnector"
import { useConnector } from "./useConnector"
import {
  CONNECTOR_DETAILS,
  getConnectorUrl,
  isProxiedThroughServer,
  isSelfSignedAllowed,
} from "./connectorDetails"
import { useUpdateConnector } from "./useUpdateConnector"
import { ErrorAlert } from "../errors/ErrorMessage"
import { PageContainer } from "../common/PageContainer"
import { PageSection } from "../common/PageSection"

const FORM_ID = "connector-form"

const TopAlertStack = styled(Stack)(function styleTopAlertStack({ theme }) {
  return {
    marginTop: theme.spacing(2),
  }
})

const FormActionsStack = styled(Stack)(function styleFormActionsStack({
  theme,
}) {
  return {
    gap: theme.spacing(1),
    padding: theme.spacing(0, 2, 2),
  }
})

const URL_REGEX =
  /^(https?:\/\/)?([\w-]+\.)*[\w-]+(:\d{1,5})?(\/[\w- ./?%&=]*)?$/

export type FormData = {
  urlValue: string
  username: string
  passwordAsSecretId: string
  allowSelfSigned: boolean
  proxyThroughServer: boolean
}

function ControlledCheckboxField({
  control,
  name,
  label,
  caption,
}: {
  control: Control<FormData>
  name: FieldPathByValue<FormData, boolean>
  label: string
  caption: string
}) {
  // react-hook-form is on React Compiler's incompatible-library list.
  // TODO: drop this opt-out once React Compiler handles react-hook-form, and verify the form still tracks state correctly.
  "use no memo"

  return (
    <Controller
      control={control}
      name={name}
      render={function renderCheckboxField({ field }) {
        return (
          <CheckboxField
            checked={field.value}
            onChange={field.onChange}
            label={label}
            caption={caption}
          />
        )
      }}
    />
  )
}

export type ConnectorFormConfig = {
  connectorType: SettingsConnectorType
  connectorId?: string
  onSubmitSuccess: () => void
  /** Rendered below the form's actions, in a `PageContainer` with `disableGutters`. */
  children?: ReactNode
  urlHelperText?: ReactNode
  topAlert: ReactNode
  usernameFieldLabel?: string
  passwordFieldLabel?: string
  /** When provided, TestConnection is rendered; parent provides the async method to test the connection. */
  testConnection?: TestConnectionFn
  renderExtraActions?: () => ReactNode
}

export const ConnectorForm = memo(function ConnectorForm({
  connectorType,
  connectorId,
  onSubmitSuccess,
  children,
  urlHelperText,
  topAlert,
  usernameFieldLabel,
  passwordFieldLabel,
  testConnection,
  renderExtraActions,
}: ConnectorFormConfig) {
  // react-hook-form is on React Compiler's incompatible-library list.
  // TODO: drop this opt-out once React Compiler handles react-hook-form, and verify the form still tracks state correctly.
  "use no memo"

  const { t } = useLingui()
  const { data: connector } = useConnector({
    id: connectorId,
    type: connectorType,
  })
  const isEditing = !!connectorId
  const { hasUrl, canProxyThroughServer } = CONNECTOR_DETAILS[connectorType]
  const {
    control,
    formState: { isValid, disabled, errors },
    watch,
    handleSubmit,
  } = useForm<FormData>({
    mode: "onChange",
    defaultValues: {
      urlValue: "",
      username: "",
      passwordAsSecretId: "",
      allowSelfSigned: false,
      proxyThroughServer: false,
    },
    values: {
      urlValue: getConnectorUrl(connector) ?? "",
      username: connector?.username ?? "",
      passwordAsSecretId: connector?.passwordAsSecretId ?? "",
      allowSelfSigned: isSelfSignedAllowed(connector),
      proxyThroughServer: isProxiedThroughServer(connector),
    },
  })
  const data = watch()
  const { mutateAsync: addConnector } = useAddConnector({
    type: connectorType,
  })
  const { mutateAsync: updateConnector } = useUpdateConnector({
    type: connectorType,
  })
  const { mutate: submit } = useMutation$({
    mutationFn: (_formData: FormData) => {
      const payload = {
        username: data.username,
        passwordAsSecretId: data.passwordAsSecretId,
        ...(hasUrl && {
          url: data.urlValue,
          allowSelfSigned: data.allowSelfSigned,
        }),
        ...(canProxyThroughServer && {
          proxyThroughServer: data.proxyThroughServer,
        }),
      }
      if (isEditing && connectorId) {
        return from(updateConnector({ id: connectorId, ...payload }))
      }
      return from(addConnector(payload))
    },
    onSuccess: () => {
      notify("actionSuccess")
      onSubmitSuccess()
    },
  })

  return (
    <>
      <PageContainer>
        <TopAlertStack>{topAlert}</TopAlertStack>
      </PageContainer>
      <PageContainer disableGutters>
        <form id={FORM_ID} onSubmit={handleSubmit((values) => submit(values))}>
          <PageSection variant="stack">
            {hasUrl && (
              <ControlledTextField
                control={control}
                fullWidth
                label="URL"
                name="urlValue"
                helperText={urlHelperText}
                rules={{
                  required: true,
                  pattern: { value: URL_REGEX, message: t`Invalid URL` },
                  validate: function validateHttpScheme(url) {
                    return (
                      isHttpUrl(url) ||
                      t`Enter the full address, starting with http:// or https://`
                    )
                  },
                }}
              />
            )}
            <ControlledTextField
              control={control}
              fullWidth
              label={usernameFieldLabel ?? t`Username`}
              name="username"
              rules={{ required: true }}
            />
            <ControlledSecretSelect
              control={control}
              fullWidth
              label={passwordFieldLabel ?? t`Password secret`}
              name="passwordAsSecretId"
              rules={{ required: true }}
            />
            {hasUrl && (
              <ControlledCheckboxField
                control={control}
                name="allowSelfSigned"
                label={t`Allow self-signed certificate`}
                caption={t`Used by API sync, metadata, and download requests. Browser connection tests may still require trusting the certificate in your browser.`}
              />
            )}
            {canProxyThroughServer && (
              <ControlledCheckboxField
                control={control}
                name="proxyThroughServer"
                label={t`Use oboku's server as a proxy`}
                caption={t`oboku's server sends some requests for you, such as the connection test or book downloads, for a server that refuses requests from the browser (CORS). The books it downloads count towards your monthly download quota.`}
              />
            )}
            {!!errors.root && <ErrorAlert error={errors.root.message} />}
            {testConnection && (
              <TestConnection
                connectionData={{
                  url: data.urlValue,
                  username: data.username,
                  passwordAsSecretId: data.passwordAsSecretId,
                  allowSelfSigned: data.allowSelfSigned,
                  proxyThroughServer: data.proxyThroughServer,
                }}
                connectorType={connectorType}
                testConnection={testConnection}
              />
            )}
          </PageSection>
        </form>
        <FormActionsStack>
          {renderExtraActions?.()}
          <Button
            disabled={disabled || !isValid}
            form={FORM_ID}
            type="submit"
            variant="contained"
          >
            <Trans>Confirm</Trans>
          </Button>
        </FormActionsStack>
        {children}
      </PageContainer>
    </>
  )
})
