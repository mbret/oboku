import type { ObokuErrorCode, SourceType } from "@oboku/shared"
import { toSourceErrorCode } from "./toSourceErrorCode.js"

/** The code that `toSourceErrorCode` gives the error `operation` rejects with. Rejects when `operation` resolves. */
export const readSourceErrorCode = (
  sourceType: SourceType,
  operation: Promise<unknown>,
): Promise<ObokuErrorCode | undefined> =>
  operation.then(
    function failOnSuccess() {
      throw new Error("The operation succeeded")
    },
    function readErrorCode(error: unknown) {
      return toSourceErrorCode(sourceType, error)
    },
  )
