import {
  type ObokuErrorCode,
  ObokuSharedError,
  type SourceType,
} from "@oboku/shared"
import { throwSourceError } from "./toSourceErrorCode.js"

/** The code that `throwSourceError` gives the error `operation` rejects with. Rejects when `operation` resolves. */
export const readSourceErrorCode = (
  sourceType: SourceType,
  operation: Promise<unknown>,
): Promise<ObokuErrorCode | undefined> =>
  operation.catch(throwSourceError(sourceType)).then(
    function failOnSuccess() {
      throw new Error("The operation succeeded")
    },
    function readErrorCode(error: unknown) {
      return error instanceof ObokuSharedError ? error.code : undefined
    },
  )
