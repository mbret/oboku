import { memo, type ReactNode, useEffect } from "react"
import { useMutation } from "@tanstack/react-query"
import { Button } from "@mui/material"
import { useDecryptedSecret } from "../secrets/useDecryptedSecret"
import {
  useUnlockedMasterKey,
  useUnlockMasterKey,
} from "../secrets/useUnlockMasterKey"
import { useDebouncedValue } from "../common/useDebouncedValue"
import { isHttpUrl, type SettingsConnectorType } from "@oboku/shared"
import { Alert, AlertTitle } from "@mui/material"
import { CONNECTOR_DETAILS } from "./connectorDetails"

export type ConnectionStatusQueryResult = {
  status: "pending" | "success" | "error"
  isFetching: boolean
  /** true = success, false = connection failed, undefined = not yet resolved */
  success: boolean | undefined
}

export type ConnectionStatusProps = ConnectionStatusQueryResult & {
  renderUnlockAction?: () => ReactNode
}

const MESSAGE_TESTING = "Testing connection..."
const MESSAGE_WAITING = "Waiting for a valid address and credentials..."
const MESSAGE_SUCCESS = "Connection successful"
const MESSAGE_ERROR = "Unable to connect"

/**
 * Shared connection test Alert. Wording is the same for all plugins.
 * Parent provides the async test method.
 */
const ConnectionStatus = memo(function ConnectionStatus({
  status,
  isFetching,
  success,
  renderUnlockAction,
}: ConnectionStatusProps) {
  const severity =
    status === "pending" || isFetching
      ? "info"
      : success === false
        ? "error"
        : "success"

  const message = isFetching
    ? MESSAGE_TESTING
    : status === "pending"
      ? MESSAGE_WAITING
      : success === false
        ? MESSAGE_ERROR
        : MESSAGE_SUCCESS

  return (
    <Alert
      severity={severity}
      sx={{ alignSelf: "stretch" }}
      action={renderUnlockAction?.()}
    >
      <AlertTitle>Test connection</AlertTitle>
      {message}
    </Alert>
  )
})

/** Resolved params passed to testConnection (url, username, password). */
export type ConnectionParams = {
  url: string
  username: string
  password: string
  allowSelfSigned?: boolean
  proxyThroughServer?: boolean
}

export type ConnectionData = Pick<
  ConnectionParams,
  "url" | "username" | "allowSelfSigned" | "proxyThroughServer"
> & {
  passwordAsSecretId: string
}

/** Async test connection; receives the resolved credentials. */
export type TestConnectionFn = (params: ConnectionParams) => Promise<boolean>

export type TestConnectionProps = {
  connectionData: ConnectionData
  connectorType: SettingsConnectorType
  testConnection: TestConnectionFn
}

/**
 * Resolves credentials from connectionData, runs testConnection and renders
 * ConnectionStatus.
 */
export function TestConnection({
  connectionData,
  connectorType,
  testConnection,
}: TestConnectionProps) {
  const { masterKey, unlockMasterKey } = useUnlockMasterKey()
  const {
    url,
    username,
    passwordAsSecretId,
    allowSelfSigned,
    proxyThroughServer,
  } = connectionData
  const connectionKey = JSON.stringify(connectionData)
  const isSettled = useDebouncedValue(connectionKey, 500) === connectionKey
  const { data: unlockedMasterKey } = useUnlockedMasterKey()
  const { data: secret } = useDecryptedSecret({
    id: passwordAsSecretId,
    masterKey: unlockedMasterKey,
    enabled: !!passwordAsSecretId && !!unlockedMasterKey,
  })

  const params: ConnectionParams = {
    url,
    username,
    password: secret ?? "",
    allowSelfSigned,
    proxyThroughServer,
  }
  const hasValidUrl =
    !CONNECTOR_DETAILS[connectorType].hasUrl || isHttpUrl(params.url)
  const isTestable = hasValidUrl && !!params.username && !!params.password

  const {
    mutate,
    reset,
    status,
    data: success,
  } = useMutation({
    mutationKey: [connectorType, "test-connection"],
    mutationFn: () => testConnection(params),
    retry: false,
  })

  useEffect(
    function testSettledConnection() {
      void connectorType
      void secret
      void testConnection

      if (!isSettled) return

      if (!isTestable) {
        reset()
        return
      }

      mutate()
    },
    [
      connectorType,
      isTestable,
      isSettled,
      mutate,
      reset,
      secret,
      testConnection,
    ],
  )

  const connectionStatus: ConnectionStatusQueryResult["status"] =
    !isTestable || status === "idle" || status === "pending"
      ? "pending"
      : status === "error" || success === false
        ? "error"
        : "success"

  const renderUnlockAction = (): ReactNode =>
    masterKey ? undefined : (
      <Button onClick={unlockMasterKey} sx={{ alignSelf: "center" }}>
        Unlock
      </Button>
    )

  return (
    <ConnectionStatus
      status={connectionStatus}
      isFetching={status === "pending"}
      success={success}
      renderUnlockAction={renderUnlockAction}
    />
  )
}
