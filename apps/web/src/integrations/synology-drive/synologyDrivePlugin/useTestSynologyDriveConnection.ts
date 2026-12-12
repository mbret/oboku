import { connectorsSignInToSynologyDrive } from "@oboku/shared"
import type { TestConnectionFn } from "../../../connectors/TestConnection"
import { useHttpClientApi } from "../../../http"
import { signInSynologyDrive } from "./client"

export const useTestSynologyDriveConnection = (): TestConnectionFn => {
  const httpClientApi = useHttpClientApi()

  return async function testSynologyDriveConnection({
    url,
    username,
    password,
    allowSelfSigned,
    proxyThroughServer,
  }) {
    try {
      if (proxyThroughServer) {
        await connectorsSignInToSynologyDrive({
          client: httpClientApi.sdkClient,
          body: {
            url,
            username,
            providerCredentials: { password },
            allowSelfSigned,
          },
        })
      } else {
        await signInSynologyDrive({ baseUrl: url, username, password })
      }

      return true
    } catch {
      return false
    }
  }
}
