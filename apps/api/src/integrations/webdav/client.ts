import { AuthType, createClient } from "webdav"
import { getUserAddressRequestOptions } from "../../http/userAddressAgents.js"

export const createWebdavClient = (connector: {
  allowSelfSigned?: boolean
  password: string
  url: string
  username: string
}) =>
  createClient(connector.url, {
    username: connector.username,
    password: connector.password,
    authType: AuthType.Auto,
    ...getUserAddressRequestOptions({
      allowSelfSigned: connector.allowSelfSigned,
    }),
  })
