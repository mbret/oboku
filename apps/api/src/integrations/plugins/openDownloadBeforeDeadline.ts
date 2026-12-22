import { settleUnlessAborted } from "../../http/settleUnlessAborted.js"
import { toReadable } from "./sourceFile.js"

/**
 * Settles as `settleUnlessAborted` does. If the download still opens after
 * `deadline` aborted, its stream is destroyed.
 */
export const openDownloadBeforeDeadline = <
  TDownload extends { stream: NodeJS.ReadableStream },
>(
  pendingDownload: Promise<TDownload>,
  deadline: AbortSignal,
) =>
  settleUnlessAborted(pendingDownload, deadline).catch(function endLateDownload(
    error: unknown,
  ): never {
    pendingDownload.then(
      function endDownloadOpenedPastDeadline({ stream }) {
        toReadable(stream).destroy()
      },
      function ignoreFailedDownload() {},
    )

    throw error
  })
