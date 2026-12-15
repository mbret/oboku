import type {
  SettingsConnectorDocType,
  SettingsConnectorType,
} from "@oboku/shared"
import { ROUTES } from "../navigation/routes"

export const CONNECTOR_DETAILS: Record<
  SettingsConnectorType,
  {
    label: string
    integrationRoute: string
    /** False for a connector type whose server address is fixed: its connectors store no URL. */
    hasUrl: boolean
    canProxyThroughServer: boolean
  }
> = {
  "synology-drive": {
    label: "Synology Drive",
    integrationRoute: ROUTES.INTEGRATION_SYNOLOGY_DRIVE,
    hasUrl: true,
    canProxyThroughServer: true,
  },
  "synology-file-station": {
    label: "Synology File Station",
    integrationRoute: ROUTES.INTEGRATION_SYNOLOGY_FILE_STATION,
    hasUrl: true,
    canProxyThroughServer: true,
  },
  koofr: {
    label: "Koofr",
    integrationRoute: ROUTES.INTEGRATION_KOOFR,
    hasUrl: false,
    canProxyThroughServer: false,
  },
  webdav: {
    label: "WebDAV",
    integrationRoute: ROUTES.INTEGRATION_WEBDAV,
    hasUrl: true,
    canProxyThroughServer: true,
  },
  server: {
    label: "Server",
    integrationRoute: ROUTES.INTEGRATION_SERVER,
    hasUrl: false,
    canProxyThroughServer: false,
  },
  opds: {
    label: "OPDS",
    integrationRoute: ROUTES.OPDS_CATALOGS,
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
