import { createWebdavClient } from "./client.js"
import { throwWebdavFailure } from "./operations.js"

export const listWebdavDirectory = ({
  path,
  signal,
  ...connection
}: Parameters<typeof createWebdavClient>[0] & {
  path: string
  signal: AbortSignal
}) =>
  createWebdavClient(connection)
    .getDirectoryContents(path, { signal })
    .catch(function throwListingFailure(error: unknown) {
      return throwWebdavFailure(error, signal)
    })
