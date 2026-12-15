import { useMutation } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { isMasterKeyRemembered } from "../../../auth/AuthorizeActionDialog"
import { isCancelError } from "../../../errors/errors.shared"

const suppressGlobalErrorToast = { suppressGlobalErrorToast: true }

/**
 * The connection of a library sync form to its source, and the state of its
 * picker. It connects on mount when the master key is remembered. Opening the
 * picker connects first when the form has no connection. Give the component
 * that calls it a `key` per connector: the connection and the pending picker
 * belong to one connector.
 */
export function useLibrarySyncConnection<Connection>({
  connectorId,
  connect,
}: {
  connectorId: string
  connect: (connectorId: string) => Promise<Connection>
}) {
  const connectMutation = useMutation({
    mutationFn: connect,
    meta: suppressGlobalErrorToast,
  })
  const [isPicking, setIsPicking] = useState(false)
  const data = connectMutation.data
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
    data,
    isDisabled: !connectorId,
    isConnecting: connectMutation.isPending,
    error: isCancelled ? undefined : (connectMutation.error ?? undefined),
    connect: function connectToSource() {
      connectMutation.mutate(connectorId)
    },
    openPicker: function openPicker() {
      if (data) {
        setIsPicking(true)
        return
      }

      connectMutation.mutate(connectorId, {
        onSuccess: function openPickerOnceConnected() {
          setIsPicking(true)
        },
      })
    },
    isPickerOpen: isPicking && data !== undefined,
    closePicker: function closePicker() {
      setIsPicking(false)
    },
    /** Drops the connection, such as one whose session the source ended. */
    disconnect: function disconnect() {
      setIsPicking(false)
      connectMutation.reset()
    },
  }
}

export type LibrarySyncConnection = ReturnType<typeof useLibrarySyncConnection>
