import type {
  SettingsConnectorDocType,
  SettingsConnectorType,
} from "@oboku/shared"

export const CONNECTOR_DETAILS: Record<
  SettingsConnectorType,
  {
    label: string
    /** False for a connector type whose server address is fixed: its connectors store no URL. */
    hasUrl: boolean
    canProxyThroughServer: boolean
  }
> = {
  "synology-drive": {
    label: "Synology Drive",
    hasUrl: true,
    canProxyThroughServer: true,
  },
  "synology-file-station": {
    label: "Synology File Station",
    hasUrl: true,
    canProxyThroughServer: true,
  },
  koofr: {
    label: "Koofr",
    hasUrl: false,
    canProxyThroughServer: false,
  },
  webdav: {
    label: "WebDAV",
    hasUrl: true,
    canProxyThroughServer: true,
  },
  server: {
    label: "Server",
    hasUrl: false,
    canProxyThroughServer: false,
  },
  opds: {
    label: "OPDS",
    hasUrl: true,
    canProxyThroughServer: true,
  },
}

export const getConnectorUrl = (
  connector: SettingsConnectorDocType | undefined,
) => (connector && "url" in connector ? connector.url : undefined)

export function toConnectorLabel(connector: SettingsConnectorDocType) {
  const url = getConnectorUrl(connector)

  if (!url) return connector.username

  return `${url} (${connector.username})`
}

export const isSettingsConnectorType = (
  type: string | undefined,
): type is SettingsConnectorType =>
  type !== undefined && Object.hasOwn(CONNECTOR_DETAILS, type)

export const isSelfSignedAllowed = (
  connector: SettingsConnectorDocType | undefined,
) =>
  !!connector && "allowSelfSigned" in connector && !!connector.allowSelfSigned

export const isProxiedThroughServer = (
  connector: SettingsConnectorDocType | undefined,
) =>
  !!connector &&
  "proxyThroughServer" in connector &&
  !!connector.proxyThroughServer
