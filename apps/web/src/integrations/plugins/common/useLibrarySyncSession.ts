import { type UseMutationOptions, useMutation } from "@tanstack/react-query"
import { useEffect, useEffectEvent, useState } from "react"
import { isCancelError } from "../../../errors/errors.shared"

/** How a library sync form signs in to its source. */
export type LibrarySyncConnection<Session> = {
  connect: () => Promise<Session>
  /**
   * Whether `connect` needs nothing from the user, such as a password or a
   * sign-in window. The form reads it when it opens, and then connects.
   */
  canConnectWithoutUser: () => boolean
}

/**
 * The session of a library sync form with its source. It connects on mount
 * when the connection needs nothing from the user. Give the component that
 * calls it a `key` per connection, such as a connector id: the session
 * belongs to one connection.
 */
export function useLibrarySyncSession<Session>({
  connection,
  meta,
}: {
  connection: LibrarySyncConnection<Session> | undefined
} & Pick<
  UseMutationOptions<Session, Error, LibrarySyncConnection<Session>>,
  "meta"
>) {
  const connectMutation = useMutation({
    mutationFn: function connectWith(
      connection: LibrarySyncConnection<Session>,
    ) {
      return connection.connect()
    },
    meta,
  })
  const { submittedAt: connectStartedAt } = connectMutation
  const [errorByEndedConnect, setErrorByEndedConnect] = useState<
    ReadonlyMap<number, unknown>
  >(new Map())
  const isSessionEnded = errorByEndedConnect.has(connectStartedAt)
  const isCancelled = isCancelError(connectMutation.error)
  const connectWhenNoUserInputIsNeeded = useEffectEvent(
    function connectWhenNoUserInputIsNeeded() {
      if (connection?.canConnectWithoutUser()) {
        connectMutation.mutate(connection)
      }
    },
  )

  useEffect(function connectOnMount() {
    connectWhenNoUserInputIsNeeded()
  }, [])

  return {
    data: isSessionEnded ? undefined : connectMutation.data,
    connectStartedAt,
    isConnecting: connectMutation.isPending,
    /** Why the last connect failed, or why the source ended its session. */
    error: isCancelled
      ? undefined
      : (connectMutation.error ?? errorByEndedConnect.get(connectStartedAt)),
    /** `undefined` while the form has no connection, such as no connector. */
    connect:
      connection &&
      function connectToSource(options?: {
        onSuccess?: (session: Session) => void
      }) {
        connectMutation.mutate(connection, options)
      },
    /**
     * Ends the session of `data` with the error that shows that the source
     * ended it. It has no effect on a session that connects later.
     */
    endSession: function endSession(error: unknown) {
      setErrorByEndedConnect(function addEndedConnect(errorByEndedConnect) {
        return new Map([...errorByEndedConnect, [connectStartedAt, error]])
      })
    },
  }
}
