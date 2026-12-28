import { useLingui } from "@lingui/react/macro"
import { BlockRounded } from "@mui/icons-material"
import { ListItem, ListItemIcon, ListItemText } from "@mui/material"
import { OPDS_SERVED_CONNECTOR_TYPES, type SourceType } from "@oboku/shared"
import type { UseQueryResult } from "@tanstack/react-query"
import { generatePath } from "react-router"
import { ListItemLink } from "../../../common/lists"
import { PageSection } from "../../../common/PageSection"
import { useConfig } from "../../../config/useConfig"
import { useConnectorConnections } from "../../../connectors/connection/useConnectorConnections"
import { toConnectorLabel } from "../../../connectors/connectorDetails"
import { ROUTES } from "../../../navigation/routes"
import { isQueryUnavailable } from "../../../queries/isQueryUnavailable"
import { useSettings } from "../../../settings/useSettings"
import { useGoogleConnection } from "../../google/connection/useGoogleConnection"
import { plugin as googleDrivePlugin } from "../../google/googleDrivePlugin"
import { getPluginByType, type Plugin, plugins } from "../../plugins/configure"
import { getSourceIntegrationPath } from "../../plugins/sourceUrlSegment"
import { useGetIsPluginVisible } from "../../plugins/useIsPluginEnabled"

const isServedConnectorType = (type: string) =>
  OPDS_SERVED_CONNECTOR_TYPES.some((servedType) => servedType === type)

type QueryState = Pick<
  UseQueryResult,
  "data" | "isError" | "isPending" | "fetchStatus"
>

const toQueriesState = (queries: QueryState[]) => {
  const isEveryQueryLoaded = queries.every((query) => query.data !== undefined)

  if (isEveryQueryLoaded) return "loaded"

  const isAnyQueryUnavailable = queries.some(
    (query) => query.isError || isQueryUnavailable(query),
  )

  return isAnyQueryUnavailable ? "unavailable" : "loading"
}

type SetUpSource = {
  key: string
  to: string
  plugin: Plugin
  detail: string
}

function NoteItem({ text }: { text: string }) {
  return (
    <ListItem>
      <ListItemText secondary={text} />
    </ListItem>
  )
}

function SetUpSourcesSection({
  isGoogleDriveServed,
}: {
  isGoogleDriveServed: boolean
}) {
  const { t, i18n } = useLingui()
  const googleConnectionQuery = useGoogleConnection({
    enabled: isGoogleDriveServed,
  })
  const connectorConnectionsQuery = useConnectorConnections()
  const settingsQuery = useSettings()
  const queriesState = toQueriesState(
    isGoogleDriveServed
      ? [googleConnectionQuery, connectorConnectionsQuery, settingsQuery]
      : [connectorConnectionsQuery, settingsQuery],
  )
  const googleConnection = isGoogleDriveServed
    ? googleConnectionQuery.data?.connection
    : null
  const connectedConnectorIds = new Set(
    connectorConnectionsQuery.data?.connections
      .filter(({ status }) => status === "connected")
      .map(({ connectorId }) => connectorId),
  )
  const connectedConnectors =
    settingsQuery.data?.connectors?.filter(
      function isConnectedServedConnector(connector) {
        return (
          isServedConnectorType(connector.type) &&
          connectedConnectorIds.has(connector.id)
        )
      },
    ) ?? []
  const setUpSources: SetUpSource[] = [
    ...(googleConnection
      ? [
          {
            key: "google",
            to: getSourceIntegrationPath(googleDrivePlugin.type),
            plugin: googleDrivePlugin,
            detail: googleConnection.accountName,
          },
        ]
      : []),
    ...connectedConnectors.map(function toSetUpConnector(connector) {
      return {
        key: connector.id,
        to: generatePath(ROUTES.INTEGRATION_CONNECTORS_EDIT, {
          type: connector.type,
          id: connector.id,
        }),
        plugin: getPluginByType(connector.type),
        detail: toConnectorLabel(connector),
      }
    }),
  ]
  const isNothingSetUp = queriesState === "loaded" && setUpSources.length === 0

  return (
    <PageSection title={t`Sources set up`}>
      <NoteItem
        text={t`Catalogs list the books of these sources. They leave out books under a protected tag or marked not interested.`}
      />
      {queriesState === "loading" && (
        <NoteItem text={t`Loading the sources set up…`} />
      )}
      {queriesState === "unavailable" && (
        <NoteItem text={t`The sources set up can't be loaded right now.`} />
      )}
      {isNothingSetUp && (
        <NoteItem text={t`Nothing set up yet. Add a source below.`} />
      )}
      {queriesState === "loaded" &&
        setUpSources.map(function toSetUpSourceItem({
          key,
          to,
          plugin,
          detail,
        }) {
          return (
            <ListItemLink
              key={key}
              to={to}
              icon={<plugin.Icon />}
              primary={i18n._(plugin.name)}
              secondary={detail}
            />
          )
        })}
    </PageSection>
  )
}

function AvailableSourcesSection({
  isGoogleDriveServed,
}: {
  isGoogleDriveServed: boolean
}) {
  const { t, i18n } = useLingui()

  return (
    <PageSection title={t`Sources available`}>
      {isGoogleDriveServed && (
        <ListItemLink
          to={getSourceIntegrationPath(googleDrivePlugin.type)}
          icon={<googleDrivePlugin.Icon />}
          primary={i18n._(googleDrivePlugin.name)}
        />
      )}
      {OPDS_SERVED_CONNECTOR_TYPES.map(
        function toServedConnectorTypeItem(type) {
          const { Icon, name } = getPluginByType(type)

          return (
            <ListItemLink
              key={type}
              to={getSourceIntegrationPath(type)}
              icon={<Icon />}
              primary={i18n._(name)}
            />
          )
        },
      )}
    </PageSection>
  )
}

function UnservedSourcesSection({
  unservedPlugins,
}: {
  unservedPlugins: Plugin[]
}) {
  const { t, i18n } = useLingui()

  if (unservedPlugins.length === 0) return null

  const names = unservedPlugins
    .map(({ name }) => i18n._(name))
    .toSorted((a, b) => a.localeCompare(b, i18n.locale))
    .join(", ")

  return (
    <PageSection title={t`Sources not available yet`}>
      <ListItem>
        <ListItemIcon>
          <BlockRounded />
        </ListItemIcon>
        <ListItemText primary={names} />
      </ListItem>
    </PageSection>
  )
}

export function CatalogSourcesSection() {
  const { data: config } = useConfig()
  const isPluginVisible = useGetIsPluginVisible()
  const isGoogleDriveServed = !!config?.FEATURE_GOOGLE_CONNECTION_ENABLED
  const servedTypes: ReadonlyArray<SourceType> = isGoogleDriveServed
    ? [googleDrivePlugin.type, ...OPDS_SERVED_CONNECTOR_TYPES]
    : OPDS_SERVED_CONNECTOR_TYPES
  const unservedPlugins = plugins.filter(
    (plugin) => isPluginVisible(plugin) && !servedTypes.includes(plugin.type),
  )

  return (
    <>
      <SetUpSourcesSection isGoogleDriveServed={isGoogleDriveServed} />
      <AvailableSourcesSection isGoogleDriveServed={isGoogleDriveServed} />
      <UnservedSourcesSection unservedPlugins={unservedPlugins} />
    </>
  )
}
