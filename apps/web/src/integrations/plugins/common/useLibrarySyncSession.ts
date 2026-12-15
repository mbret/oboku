import { type UseMutationOptions, useMutation } from "@tanstack/react-query"
import { useEffect } from "react"
import { isMasterKeyRemembered } from "../../../auth/AuthorizeActionDialog"
import { isCancelError } from "../../../errors/errors.shared"

/**
 * The session of a library sync form with its source, which signs in with a
 * connector. It connects on mount when the master key is remembered. Give the
 * component that calls it a `key` per connector: the session belongs to one
 * connector.
 */
export function useLibrarySyncSession<Session>({
  connectorId,
  connect,
  meta,
}: {
  connectorId: string
  connect: (connectorId: string) => Promise<Session>
} & Pick<UseMutationOptions<Session, Error, string>, "meta">) {
  const connectMutation = useMutation({ mutationFn: connect, meta })
  const isCancelled = isCancelError(connectMutation.error)

  useEffect(
    function connectWhenMasterKeyIsRemembered() {
      if (connectorId && isMasterKeyRemembered()) {
        connectMutation.mutate(connectorId)
      }
    },
    [connectorId, connectMutation.mutate],
  )

  return {
    data: connectMutation.data,
    connectStartedAt: connectMutation.submittedAt,
    isConnecting: connectMutation.isPending,
    error: isCancelled ? undefined : (connectMutation.error ?? undefined),
    connect: function connectToSource(options?: { onSuccess?: () => void }) {
      connectMutation.mutate(connectorId, options)
    },
    disconnect: connectMutation.reset,
  }
}
