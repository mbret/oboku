import { isMasterKeyRemembered } from "../../../auth/AuthorizeActionDialog"
import type { LibrarySyncConnection } from "./useLibrarySyncSession"

export const toConnectorConnection = <Session>(
  connectorId: string,
  connect: (connectorId: string) => Promise<Session>,
): LibrarySyncConnection<Session> | undefined =>
  connectorId
    ? {
        connect: function connectWithConnector() {
          return connect(connectorId)
        },
        canConnectWithoutUser: isMasterKeyRemembered,
      }
    : undefined
