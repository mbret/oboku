import type { TestConnectionFn } from "../../../connectors/TestConnection"
import { useHttpClientApi } from "../../../http"
import type { SynologySessionSource } from "./useRequestSynologySession"

/** Tests a connection by signing in to the NAS with `signIn`. */
export const useTestSynologyConnection = (
  signIn: SynologySessionSource["signIn"],
): TestConnectionFn => {
  const httpClientApi = useHttpClientApi()

  return async function testSynologyConnection(connection) {
    try {
      await signIn({ connection, httpClientApi })

      return true
    } catch {
      return false
    }
  }
}
