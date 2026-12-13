import { Injectable } from "@nestjs/common"
import type {
  ConnectableConnectorType,
  SecretDocType,
  SettingsConnectorDocType,
} from "@oboku/shared"
import {
  AtRestCipher,
  PROVIDER_CONNECTION_CREDENTIALS_PURPOSE,
} from "../crypto/at-rest-cipher.js"
import type { SourceConnectionPostgresEntity } from "../features/postgres/entities.js"
import { SourceConnectionPostgresService } from "../features/postgres/source-connection-postgres.service.js"
import { isRecord } from "../http/isRecord.js"
import { isKoofrConnector } from "../integrations/koofr/index.js"
import { isWebdavConnector } from "../integrations/webdav/index.js"

/** A secret's value as the app stores it, encrypted with the user's master key. */
export type EncryptedSecretValue = NonNullable<SecretDocType["value"]>

export type ConnectableConnector = Extract<
  SettingsConnectorDocType,
  { type: ConnectableConnectorType }
>

/**
 * A connector's credentials: the connector, and its password secret's
 * encrypted value, as they were when the user connected it. Each source keeps
 * the connectors of its own type only.
 */
export type ConnectorCredentials = {
  connector: ConnectableConnector
  passwordSecretValue: EncryptedSecretValue | null
  password: string
}

/** What each source grants, as the API keeps it. */
export type SourceCredentials = {
  google: { refreshToken: string }
} & Record<ConnectableConnectorType, ConnectorCredentials>

export type ConnectionSource = keyof SourceCredentials

type SourceKey<P extends ConnectionSource = ConnectionSource> = {
  userId: number
  provider: P
}

type ConnectionKey<P extends ConnectionSource = ConnectionSource> =
  SourceKey<P> & { accountId: string }

/** A source with its own credentials, never another source's. */
type SourceAndCredentials = {
  [P in ConnectionSource]: {
    provider: P
    credentials: SourceCredentials[P]
  }
}[ConnectionSource]

const isEncryptedSecretValue = (
  value: unknown,
): value is EncryptedSecretValue =>
  isRecord(value) &&
  typeof value.iv === "string" &&
  typeof value.data === "string"

const toConnectorCredentialsParser = (
  isConnectorOfSource: (value: unknown) => value is ConnectableConnector,
) =>
  function parseConnectorCredentials(
    value: unknown,
  ): ConnectorCredentials | null {
    if (!isRecord(value)) return null

    const { connector, passwordSecretValue, password } = value
    const isConnectorCredentials =
      typeof password === "string" &&
      isConnectorOfSource(connector) &&
      (passwordSecretValue === null ||
        isEncryptedSecretValue(passwordSecretValue))

    if (!isConnectorCredentials) return null

    return { connector, passwordSecretValue, password }
  }

const credentialsParsers: {
  [P in ConnectionSource]: (value: unknown) => SourceCredentials[P] | null
} = {
  google: function parseGoogleCredentials(value) {
    const hasRefreshToken =
      typeof value === "object" && value !== null && "refreshToken" in value

    if (!hasRefreshToken || typeof value.refreshToken !== "string") return null

    return { refreshToken: value.refreshToken }
  },
  webdav: toConnectorCredentialsParser(isWebdavConnector),
  koofr: toConnectorCredentialsParser(isKoofrConnector),
}

/** `undefined` for invalid JSON, without the error, whose message quotes the input. */
const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** Binds the credentials to their connection, so they cannot be copied to another one. */
const toAssociatedData = ({ userId, provider, accountId }: ConnectionKey) =>
  `${userId}:${provider}:${accountId}`

/**
 * Credentials saved while a user had at most one connection per source are
 * bound to the user and source only. They stay readable until the user
 * connects that account again.
 */
const toSourceWideAssociatedData = ({ userId, provider }: SourceKey) =>
  `${userId}:${provider}`

/** A connection as `list` returns it: its key, without its credentials. */
export type StoredConnection<P extends ConnectionSource = ConnectionSource> =
  ConnectionKey<P> & {
    accountName: string
    scopes: string[]
    connectedAt: Date
    updatedAt: Date
  }

const toStoredConnection = <P extends ConnectionSource>(
  { userId, provider }: SourceKey<P>,
  connection: SourceConnectionPostgresEntity,
): StoredConnection<P> => ({
  userId,
  provider,
  accountId: connection.account_id,
  accountName: connection.account_name,
  scopes: connection.scopes,
  connectedAt: connection.connected_at,
  updatedAt: connection.updated_at,
})

/** The long-lived permissions users give the API at sources. */
@Injectable()
export class SourceConnectionsService {
  constructor(
    private readonly connectionPostgresService: SourceConnectionPostgresService,
    private readonly atRestCipher: AtRestCipher,
  ) {}

  /** The user's connections to the source without their credentials, the latest first. */
  async list<P extends ConnectionSource>(key: SourceKey<P>) {
    const connections = await this.connectionPostgresService.list(key)

    return connections.map((connection) => toStoredConnection(key, connection))
  }

  /**
   * Replaces the user's previous connection to the same account, if any. With
   * `replacesOtherAccounts`, also deletes the user's connections to the
   * source's other accounts, in one step.
   */
  async connect({
    userId,
    provider,
    credentials,
    accountId,
    accountName,
    scopes,
    replacesOtherAccounts = false,
  }: SourceAndCredentials & {
    userId: number
    accountId: string
    accountName: string
    scopes: string[]
    replacesOtherAccounts?: boolean
  }) {
    const encryptedCredentials = await this.atRestCipher.encrypt({
      purpose: PROVIDER_CONNECTION_CREDENTIALS_PURPOSE,
      plaintext: JSON.stringify(credentials),
      associatedData: toAssociatedData({ userId, provider, accountId }),
    })
    const connection = {
      userId,
      provider,
      accountId,
      encryptedCredentials,
      accountName,
      scopes,
    }

    if (replacesOtherAccounts) {
      await this.connectionPostgresService.saveAsOnlyAccount(connection)
    } else {
      await this.connectionPostgresService.save(connection)
    }
  }

  /**
   * `null` without a connection, or when its credentials no longer decrypt,
   * such as after the JWT private key was replaced.
   */
  async getCredentials<P extends ConnectionSource>(
    key: ConnectionKey<P>,
  ): Promise<SourceCredentials[P] | null> {
    const connection = await this.connectionPostgresService.find(key)

    if (!connection) return null

    const decryptBoundTo = (associatedData: string) =>
      this.atRestCipher.decrypt({
        purpose: PROVIDER_CONNECTION_CREDENTIALS_PURPOSE,
        ciphertext: connection.encrypted_credentials,
        associatedData,
      })
    const plaintext =
      (await decryptBoundTo(toAssociatedData(key))) ??
      (await decryptBoundTo(toSourceWideAssociatedData(key)))

    if (plaintext === null) return null

    return credentialsParsers[key.provider](parseJson(plaintext))
  }

  async disconnect(key: ConnectionKey) {
    await this.connectionPostgresService.delete(key)
  }

  /**
   * Deletes the connection, as `list` returned it, only while its credentials
   * are still the ones written at its `updatedAt`.
   *
   * @returns `false` when it deleted nothing.
   */
  disconnectIfUnchanged({
    userId,
    provider,
    accountId,
    updatedAt,
  }: StoredConnection) {
    return this.connectionPostgresService.deleteIfUnchanged({
      userId,
      provider,
      accountId,
      updatedAt,
    })
  }
}
