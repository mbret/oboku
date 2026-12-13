import { BadRequestException } from "@nestjs/common"
import {
  ObokuErrorCode,
  ObokuSharedError,
  type SettingsConnectorType,
} from "@oboku/shared"
import type createNano from "nano"
import { getSettings } from "../../couch/dbHelpers.js"
import type { ConnectorOfType } from "./types.js"

/**
 * Fetches a single connector by id and type from the user's settings.
 * Used to resolve url/username from connector when API credentials only hold the password.
 */
export async function getConnectorById<T extends SettingsConnectorType>(
  db: createNano.DocumentScope<unknown>,
  connectorId: string,
  connectorType: T,
): Promise<ConnectorOfType<T> | null> {
  const settings = await getSettings(db)
  const connectors = settings?.connectors ?? []
  const connector = connectors.find(
    function isRequestedConnector(candidate): candidate is ConnectorOfType<T> {
      return candidate.id === connectorId && candidate.type === connectorType
    },
  )

  return connector ?? null
}

export const SIGN_IN_DEADLINE_MS = 10_000

export const CONNECTOR_READ_DEADLINE_MS = 30_000

export const FIND_CONNECTOR_ERROR_CODES = [
  ObokuErrorCode.ERROR_CONNECTOR_NOT_CONFIGURED,
  ObokuErrorCode.ERROR_PROVIDER_CONNECTION_CONNECTOR_NOT_FOUND,
]

/**
 * @throws `ObokuSharedError` with `ERROR_CONNECTOR_NOT_CONFIGURED` without
 * `connectorId`, and with `ERROR_PROVIDER_CONNECTION_CONNECTOR_NOT_FOUND` when
 * the settings hold no such connector.
 */
export const findConnector = async <T extends SettingsConnectorType>({
  db,
  connectorId,
  type,
}: {
  db: createNano.DocumentScope<unknown>
  connectorId: string | undefined
  type: T
}) => {
  if (!connectorId) {
    throw new ObokuSharedError(ObokuErrorCode.ERROR_CONNECTOR_NOT_CONFIGURED)
  }

  const connector = await getConnectorById(db, connectorId, type)

  if (!connector) {
    throw new ObokuSharedError(
      ObokuErrorCode.ERROR_PROVIDER_CONNECTION_CONNECTOR_NOT_FOUND,
    )
  }

  return connector
}

export const requireConnectorPassword = (
  providerCredentials: { password: string } | undefined,
) => {
  if (!providerCredentials) throw new BadRequestException()

  return providerCredentials.password
}
