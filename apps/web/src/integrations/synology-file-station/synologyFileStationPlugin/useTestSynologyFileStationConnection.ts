import type { TestConnectionFn } from "../../../connectors/TestConnection"
import { useHttpClientApi } from "../../../http"
import { signInSynologyFileStation } from "./client"

export const useTestSynologyFileStationConnection = (): TestConnectionFn => {
  const httpClientApi = useHttpClientApi()

  return async function testSynologyFileStationConnection(connection) {
    try {
      await signInSynologyFileStation({ connection, httpClientApi })

      return true
    } catch {
      return false
    }
  }
}
