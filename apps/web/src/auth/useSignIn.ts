import { from, switchMap } from "rxjs"
import { useReCreateDb } from "../rxdb"
import { useHttpClientApi } from "../http"
import { useMutation$ } from "reactjrx"
import { completeAuthentication } from "./completeAuthentication"
import { useForgetAccountSessions } from "./useForgetAccountSessions"
import { usePutProfile } from "../profiles"
import { getOrCreateInstallationId } from "../common/browser"
import { createProofKey } from "./proofKey"
import { withLock } from "../common/locks/utils"
import {
  type DefaultError,
  type UseMutationOptions,
  useQueryClient,
} from "@tanstack/react-query"

type SignInVariables =
  | { email: string; password: string }
  | { googleIdToken: string }
type SignInData = { switchedAccount: boolean }

export const useSignIn = (
  options?: Pick<
    UseMutationOptions<SignInData, DefaultError, SignInVariables>,
    "onSuccess" | "onError" | "onSettled"
  >,
) => {
  const httpClientApi = useHttpClientApi()
  const { mutateAsync: reCreateDb } = useReCreateDb()
  const { mutateAsync: putProfile } = usePutProfile()
  const forgetAccountSessions = useForgetAccountSessions()
  const queryClient = useQueryClient()

  return useMutation$<SignInData, DefaultError, SignInVariables>({
    ...options,
    mutationFn: (data) => {
      const installationId = getOrCreateInstallationId()

      return from(createProofKey()).pipe(
        switchMap((proofKey) =>
          from(
            "googleIdToken" in data
              ? httpClientApi.signInWithGoogle(
                  {
                    token: data.googleIdToken,
                    installation_id: installationId,
                    public_key: proofKey.publicJwk,
                  },
                  proofKey,
                )
              : httpClientApi.signInWithEmail(
                  {
                    ...data,
                    installation_id: installationId,
                    public_key: proofKey.publicJwk,
                  },
                  proofKey,
                ),
          ).pipe(
            switchMap(({ data: auth }) =>
              completeAuthentication({
                reCreateDb,
                putProfile,
                forgetAccountSessions,
                auth,
                queryClient,
              }),
            ),
          ),
        ),
        withLock("authentication"),
      )
    },
  })
}
