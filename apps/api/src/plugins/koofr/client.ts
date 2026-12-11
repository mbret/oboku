import {
  fetchKoofrFile as fetchSharedKoofrFile,
  getKoofrFileInfo as getSharedKoofrFileInfo,
  KoofrAnswerError,
  KoofrApiError,
  listKoofrFiles as listSharedKoofrFiles,
  listKoofrFilesRecursively as listSharedKoofrFilesRecursively,
  listKoofrPlaces as listSharedKoofrPlaces,
} from "@oboku/shared"
import { toFetchFailure } from "../../http/fetchFailure.js"
import {
  createStatusFailure,
  isSuccessStatus,
  SourceRequestError,
} from "../../http/sourceRequestError.js"

const toKoofrFailure = (error: unknown) => {
  const isErrorStatus =
    error instanceof KoofrApiError && !isSuccessStatus(error.status)

  if (isErrorStatus) {
    return createStatusFailure(error.message, error.status, error)
  }

  const isUnusableAnswer =
    error instanceof KoofrAnswerError || error instanceof KoofrApiError

  if (isUnusableAnswer) {
    return new SourceRequestError("unreadable-answer", error.message, {
      cause: error,
    })
  }

  return toFetchFailure(error)
}

function throwKoofrFailure(error: unknown): never {
  throw toKoofrFailure(error)
}

export const fetchKoofrFile = (
  ...args: Parameters<typeof fetchSharedKoofrFile>
) => fetchSharedKoofrFile(...args).catch(throwKoofrFailure)

export const getKoofrFileInfo = (
  ...args: Parameters<typeof getSharedKoofrFileInfo>
) => getSharedKoofrFileInfo(...args).catch(throwKoofrFailure)

export const listKoofrFiles = (
  ...args: Parameters<typeof listSharedKoofrFiles>
) => listSharedKoofrFiles(...args).catch(throwKoofrFailure)

export const listKoofrPlaces = (
  ...args: Parameters<typeof listSharedKoofrPlaces>
) => listSharedKoofrPlaces(...args).catch(throwKoofrFailure)

export async function* listKoofrFilesRecursively(
  ...args: Parameters<typeof listSharedKoofrFilesRecursively>
) {
  try {
    yield* listSharedKoofrFilesRecursively(...args)
  } catch (error) {
    throw toKoofrFailure(error)
  }
}
