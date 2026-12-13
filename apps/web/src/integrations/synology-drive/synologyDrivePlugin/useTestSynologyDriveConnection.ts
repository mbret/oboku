import type { TestConnectionFn } from "../../../connectors/TestConnection"
import { useHttpClientApi } from "../../../http"
import { signInSynologyDrive } from "./client"

export const useTestSynologyDriveConnection = (): TestConnectionFn => {
  const httpClientApi = useHttpClientApi()

  return async function testSynologyDriveConnection(connection) {
    try {
      await signInSynologyDrive({ connection, httpClientApi })

      return true
    } catch {
      return false
    }
  }
}
