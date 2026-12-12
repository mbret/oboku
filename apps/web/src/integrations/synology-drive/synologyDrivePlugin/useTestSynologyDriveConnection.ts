import type { TestConnectionFn } from "../../../connectors/TestConnection"
import { useHttpClientApi } from "../../../http"
import { createGetFromNas, signInSynologyDrive } from "./client"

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
      await signInSynologyDrive(
        { baseUrl: url, username, password },
        createGetFromNas({
          allowSelfSigned,
          httpClientApi,
          proxyThroughServer,
        }),
      )
      return true
    } catch {
      return false
    }
  }
}
