import { msg } from "@lingui/core/macro"
import type { MessageDescriptor } from "@lingui/core"
import type {
  SettingsConnectorDocType,
  SettingsConnectorType,
} from "@oboku/shared"

export const CONNECTOR_DETAILS: Record<
  SettingsConnectorType,
  {
    label: MessageDescriptor
    /** False for a connector type whose server address is fixed: its connectors store no URL. */
    hasUrl: boolean
    canProxyThroughServer: boolean
  }
> = {
  "synology-drive": {
    label: msg`Synology Drive`,
    hasUrl: true,
    canProxyThroughServer: true,
  },
  "synology-file-station": {
    label: msg`Synology File Station`,
    hasUrl: true,
    canProxyThroughServer: true,
  },
  koofr: {
    label: msg`Koofr`,
    hasUrl: false,
    canProxyThroughServer: false,
  },
  webdav: {
    label: msg`WebDAV`,
    hasUrl: true,
    canProxyThroughServer: true,
  },
  server: {
    label: msg({
      message: "Server",
      context: "oboku's server as a connector type",
    }),
    hasUrl: false,
    canProxyThroughServer: false,
  },
  opds: {
    label: msg`OPDS`,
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
