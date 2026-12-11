import { isDeepStrictEqual } from "node:util"
import { BadRequestException, Injectable, Logger } from "@nestjs/common"
import {
  CONNECTABLE_CONNECTOR_TYPES,
  type ConnectableConnectorType,
  isConnectableConnectorType,
  type LinkDocType,
  ObokuErrorCode,
  type SettingsConnectorDocType,
} from "@oboku/shared"
import { CouchService } from "../../couch/couch.service.js"
import { fetchByIds, getSettings } from "../../couch/dbHelpers.js"
import { createObokuBadRequest } from "../../http/obokuBadRequest.js"
import { isNonPublicAddressError } from "../../http/publicAddress.js"
import {
  isPasswordRefused,
  isSignInRefused,
  SourceRequestError,
} from "../../http/sourceRequestError.js"
import { downloadFromKoofr, signInToKoofr } from "../../plugins/koofr/index.js"
import { signInToWebdav } from "../../plugins/webdav/index.js"
import { streamWebdavFile } from "../../plugins/webdav/streamWebdavFile.js"
import {
  type ConnectableConnector,
  type ConnectorCredentials,
  type EncryptedSecretValue,
  SourceConnectionsService,
  type StoredConnection,
} from "../source-connections.service.js"
import type {
  ConnectorConnectionDto,
  ConnectorConnectionStatus,
} from "./connector-connection.dto.js"

const SIGN_IN_DEADLINE_MS = 10_000

/** A book file of a connector type the API can sign in to. */
type ConnectableConnectorLink = Extract<
  LinkDocType,
  { type: ConnectableConnectorType }
>

/** A failure of a connector's server, or of the request to it, as its `cause`. */
export class ConnectorServerError extends Error {
  constructor(cause: unknown) {
    super("The connector's server did not send the file", { cause })
  }
}

/**
 * A connector with a fixed address, as Koofr's, reaches one service, so its
 * failure without a refusal is a failure of that service, not of an address
 * the user entered. An error that is not the server's is oboku's own, and
 * stays as it is.
 */
const toSignInError = (
  error: unknown,
  { hasFixedAddress }: { hasFixedAddress: boolean },
) => {
  if (isNonPublicAddressError(error)) {
    return createObokuBadRequest(ObokuErrorCode.ERROR_ADDRESS_NOT_ALLOWED)
  }

  if (isSignInRefused(error)) {
    return createObokuBadRequest(
      ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SIGN_IN_REFUSED,
    )
  }

  if (!(error instanceof SourceRequestError)) return error

  return createObokuBadRequest(
    hasFixedAddress
      ? ObokuErrorCode.ERROR_DATASOURCE_UNKNOWN
      : ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE,
  )
}

type UserDb = Awaited<ReturnType<CouchService["createNanoInstanceForUser"]>>

const readConnectors = async (db: UserDb) => {
  const settings = await getSettings(db)

  return settings?.connectors ?? []
}

/** The value of each secret the user's database holds, by id. */
const readSecretValues = async (
  db: UserDb,
  secretIds: ReadonlyArray<string>,
) => {
  const secrets = await fetchByIds(db, "secret", secretIds)

  return new Map<string, EncryptedSecretValue | null>(
    secrets.map((secret) => [secret._id, secret.value ?? null]),
  )
}

const isConnectableConnector = (
  connector: SettingsConnectorDocType,
): connector is ConnectableConnector =>
  isConnectableConnectorType(connector.type)

/** Signs in to the connector's server, as the app's connection test does. */
const signInToConnector = ({
  connector,
  password,
  signal,
}: {
  connector: ConnectableConnector
  password: string
  signal: AbortSignal
}) => {
  switch (connector.type) {
    case "webdav":
      return signInToWebdav({ connector, password, signal })
    case "koofr":
      return signInToKoofr({ connector, password, signal })
    default:
      return connector satisfies never
  }
}

/**
 * Streams the file of `link` from the server of `connector`. A WebDAV
 * server is the user's, so its stream fails past the size it states; Koofr's
 * comes as Koofr sends it. None for a link of another type than `connector`.
 */
const streamConnectorFile = async (
  { connector, password }: ConnectorCredentials,
  link: ConnectableConnectorLink,
) => {
  switch (link.type) {
    case "webdav": {
      if (connector.type !== "webdav") return null

      return streamWebdavFile({
        connector,
        password,
        filePath: link.data.filePath,
      })
    }
    case "koofr": {
      if (connector.type !== "koofr") return null

      const { stream, size } = await downloadFromKoofr(
        { username: connector.username, password },
        link.data,
      )

      return { stream, size, expectedSize: size }
    }
    default:
      return link satisfies never
  }
}

const withoutProxyThroughServer = (connector: SettingsConnectorDocType) => {
  if (connector.type !== "webdav") return connector

  const { proxyThroughServer: _proxyThroughServer, ...rest } = connector

  return rest
}

const toConnectorConnection = ({
  connectorId,
  status,
  storedConnection,
}: {
  connectorId: string
  status: ConnectorConnectionStatus
  storedConnection: Pick<StoredConnection, "connectedAt">
}): ConnectorConnectionDto => ({
  connectorId,
  status,
  connectedAt: storedConnection.connectedAt.toISOString(),
})

/**
 * The connectors whose password a user lets the API keep. Each connection
 * keeps the connector as it was when the user connected it, and the API only
 * uses the password while the connector still matches it.
 */
@Injectable()
export class ConnectorConnectionService {
  private readonly logger = new Logger(ConnectorConnectionService.name)

  constructor(
    private readonly couchService: CouchService,
    private readonly sourceConnectionsService: SourceConnectionsService,
  ) {}

  private async listStoredConnections(userId: number) {
    const { sourceConnectionsService } = this
    const connectionsByType = await Promise.all(
      CONNECTABLE_CONNECTOR_TYPES.map(
        async function listConnectionsOfType(provider) {
          return sourceConnectionsService.list({ userId, provider })
        },
      ),
    )

    return connectionsByType.flat()
  }

  /**
   * Signs in to the connector's server with `password`, then keeps a copy of
   * the connector and of its password secret's encrypted value, with the
   * password, encrypted. Replaces the connector's previous connection.
   */
  async connect({
    userId,
    email,
    connectorId,
    password,
  }: {
    userId: number
    email: string
    connectorId: string
    password: string
  }): Promise<ConnectorConnectionDto> {
    const db = await this.couchService.createNanoInstanceForUser({ email })
    const connectors = await readConnectors(db)
    const connector = connectors.find(({ id }) => id === connectorId)
    const secretValues = await readSecretValues(
      db,
      connector ? [connector.passwordAsSecretId] : [],
    )
    const passwordSecretValue = connector
      ? secretValues.get(connector.passwordAsSecretId)
      : undefined
    const isPasswordSecretStored = passwordSecretValue !== undefined

    if (!connector || !isPasswordSecretStored) {
      throw createObokuBadRequest(
        ObokuErrorCode.ERROR_PROVIDER_CONNECTION_CONNECTOR_NOT_FOUND,
      )
    }

    if (!isConnectableConnector(connector)) {
      throw new BadRequestException(
        `A ${connector.type} connector cannot be connected`,
      )
    }

    const hasFixedAddress = !("url" in connector)

    try {
      await signInToConnector({
        connector,
        password,
        signal: AbortSignal.timeout(SIGN_IN_DEADLINE_MS),
      })
    } catch (error) {
      throw toSignInError(error, { hasFixedAddress })
    }

    await this.sourceConnectionsService.connect({
      userId,
      provider: connector.type,
      credentials: { connector, passwordSecretValue, password },
      accountId: connector.id,
      accountName: hasFixedAddress ? connector.username : connector.url,
      scopes: [],
    })

    const storedConnections = await this.listStoredConnections(userId)
    const storedConnection = storedConnections.find(
      ({ accountId }) => accountId === connector.id,
    )

    if (!storedConnection) {
      throw new Error("The connector's connection was not kept")
    }

    return toConnectorConnection({
      connectorId: connector.id,
      status: "connected",
      storedConnection,
    })
  }

  /**
   * Each of the user's connector connections, with its credentials, and
   * whether its connector and its password secret's value still match the
   * copies kept when connecting. Deletes a connection whose connector or
   * password secret no longer exists, or whose credentials no longer
   * decrypt, and returns none for it.
   */
  private async readConnections({
    userId,
    email,
  }: {
    userId: number
    email: string
  }) {
    const storedConnections = await this.listStoredConnections(userId)

    if (storedConnections.length === 0) return []

    const { sourceConnectionsService } = this
    const db = await this.couchService.createNanoInstanceForUser({ email })
    const connectors = await readConnectors(db)
    const secretValues = await readSecretValues(
      db,
      connectors.map(({ passwordAsSecretId }) => passwordAsSecretId),
    )
    const connections = await Promise.all(
      storedConnections.map(
        async function toCurrentConnection(storedConnection) {
          const { provider, accountId: connectorId } = storedConnection
          const credentials =
            await sourceConnectionsService.getCredentials(storedConnection)
          const connector = connectors.find(
            ({ id, type }) => id === connectorId && type === provider,
          )
          const passwordSecretValue = connector
            ? secretValues.get(connector.passwordAsSecretId)
            : undefined
          const isPasswordSecretStored = passwordSecretValue !== undefined

          if (!credentials || !connector || !isPasswordSecretStored) {
            await sourceConnectionsService.disconnectIfUnchanged(
              storedConnection,
            )

            return null
          }

          const isUnchangedSinceConnected =
            isDeepStrictEqual(
              withoutProxyThroughServer(credentials.connector),
              withoutProxyThroughServer(connector),
            ) &&
            isDeepStrictEqual(
              credentials.passwordSecretValue,
              passwordSecretValue,
            )
          const status: ConnectorConnectionStatus = isUnchangedSinceConnected
            ? "connected"
            : "connector-changed"

          return { storedConnection, connectorId, status, credentials }
        },
      ),
    )

    return connections.filter((connection) => connection !== null)
  }

  /**
   * The user's connector connections. A connection whose connector or
   * password secret no longer exists, or whose credentials no longer decrypt,
   * is deleted.
   */
  async list({
    userId,
    email,
  }: {
    userId: number
    email: string
  }): Promise<ConnectorConnectionDto[]> {
    const connections = await this.readConnections({ userId, email })

    return connections.map(toConnectorConnection)
  }

  /**
   * The ids of the connectors the user connected that still match the copies
   * kept when connecting. Deletes connections as `list` does.
   */
  async listConnectedIds({ userId, email }: { userId: number; email: string }) {
    const connections = await this.readConnections({ userId, email })

    return connections
      .filter(({ status }) => status === "connected")
      .map(({ connectorId }) => connectorId)
  }

  /**
   * Streams a book file from the server of the connector it names, which the
   * user connected, with the password the API keeps. It reaches the server
   * through the connector as it was when connected, never the settings'
   * connector, so the password only goes to the address and username it was
   * connected with. None while the connector is not connected, or changed
   * since. A server that refuses the password (401) loses its connection, as
   * a lost Google connection does: the user connects the connector again.
   *
   * @throws `ConnectorServerError` for an error of the server or of the
   * request to it; the errors of the reads and writes of connections and
   * settings as they come.
   */
  async streamConnectedFile({
    userId,
    email,
    link,
  }: {
    userId: number
    email: string
    link: ConnectableConnectorLink
  }) {
    const { connectorId } = link.data
    const connections = await this.readConnections({ userId, email })
    const connection = connections.find(
      ({ connectorId: id, status }) =>
        id === connectorId && status === "connected",
    )

    if (!connection) return null

    try {
      return await streamConnectorFile(connection.credentials, link)
    } catch (error) {
      const isDisconnected =
        isPasswordRefused(error) &&
        (await this.sourceConnectionsService.disconnectIfUnchanged(
          connection.storedConnection,
        ))

      if (isDisconnected) {
        this.logger.warn(
          `Disconnected connector ${connectorId} of user ${userId}: its server refused the password`,
        )
      }

      throw new ConnectorServerError(error)
    }
  }

  async disconnect({
    userId,
    connectorId,
  }: {
    userId: number
    connectorId: string
  }) {
    await Promise.all(
      CONNECTABLE_CONNECTOR_TYPES.map((provider) =>
        this.sourceConnectionsService.disconnect({
          userId,
          provider,
          accountId: connectorId,
        }),
      ),
    )
  }
}
