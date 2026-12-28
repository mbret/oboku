import { type UseMutationOptions, useMutation } from "@tanstack/react-query"
import { useEffect, useEffectEvent, useState } from "react"
import { isCancelError } from "../../../errors/errors.shared"

/** How a library sync form signs in to its source. */
export type LibrarySyncConnection<Session> = {
  /** Resolves with a new object for each session. */
  connect: () => Promise<Session>
  /**
   * Whether `connect` needs nothing from the user, such as a password or a
   * sign-in window. The form reads it when it opens, and then connects.
   */
  canConnectWithoutUser: () => boolean
}

type ConnectVariables<Session> = {
  connection: LibrarySyncConnection<Session>
  lastConnectedSession: Session | undefined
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
  UseMutationOptions<Session, Error, ConnectVariables<Session>>,
  "meta"
>) {
  const connectMutation = useMutation({
    mutationFn: function connectWith({
      connection,
    }: ConnectVariables<Session>) {
      return connection.connect()
    },
    meta,
  })
  const lastConnectedSession =
    connectMutation.data ?? connectMutation.variables?.lastConnectedSession
  const [errorByEndedSession, setErrorByEndedSession] = useState<
    ReadonlyMap<Session | undefined, unknown>
  >(new Map())
  const isSessionEnded = errorByEndedSession.has(lastConnectedSession)
  const session = isSessionEnded ? undefined : connectMutation.data
  const isCancelled = isCancelError(connectMutation.error)
  const connectError = isCancelled ? null : connectMutation.error
  const connectWhenNoUserInputIsNeeded = useEffectEvent(
    function connectWhenNoUserInputIsNeeded() {
      if (connection?.canConnectWithoutUser()) {
        connectMutation.mutate({ connection, lastConnectedSession })
      }
    },
  )

  useEffect(function connectOnMount() {
    connectWhenNoUserInputIsNeeded()
  }, [])

  return {
    data: session,
    /** The current session, or the last one while there is none. */
    lastConnectedSession,
    connectStartedAt: connectMutation.submittedAt,
    isConnecting: connectMutation.isPending,
    /** Why there is no session. The error of an ended session stays until a connect succeeds. */
    error: session
      ? undefined
      : (connectError ?? errorByEndedSession.get(lastConnectedSession)),
    /** `undefined` while the form has no connection, such as no connector. */
    connect:
      connection &&
      function connectToSource(options?: {
        onSuccess?: (session: Session) => void
      }) {
        connectMutation.mutate({ connection, lastConnectedSession }, options)
      },
    /** Has no effect on a session that connected after `session`. */
    endSession: function endSession(session: Session, error: unknown) {
      setErrorByEndedSession(function addEndedSession(errorByEndedSession) {
        return new Map([...errorByEndedSession, [session, error]])
      })
    },
  }
}
