import { WEBDAV_ROOT_PATH } from "@oboku/shared"
import type { TestConnectionFn } from "../../../connectors/TestConnection"
import { useHttpClientApi } from "../../../http"
import { createWebdavDirectoryLister } from "./listDirectory"

export const useTestWebdavConnection = (): TestConnectionFn => {
  const httpClientApi = useHttpClientApi()

  return async function testWebdavConnection(params) {
    const listDirectory = createWebdavDirectoryLister({
      connection: params,
      httpClientApi,
    })

    try {
      await listDirectory(WEBDAV_ROOT_PATH)
      return true
    } catch {
      return false
    }
  }
}
