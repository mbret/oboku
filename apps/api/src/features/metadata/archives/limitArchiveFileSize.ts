import {
  arrayBufferFileAccessors,
  type FileRecord,
} from "@prose-reader/archive-reader"

/**
 * Refuses to read a file over `maxSizeBytes`. The size that a zip or RAR entry
 * declares is a safe bound: zip.js and UnRAR never expand the entry past it.
 * The size of a Kindle file is an estimate, or 0, so the bytes read count too.
 */
export const limitArchiveFileSize = (
  file: FileRecord,
  maxSizeBytes: number,
): FileRecord => {
  const refuseOverLimit = (sizeInBytes: number) => {
    if (sizeInBytes > maxSizeBytes) {
      throw new Error(
        `${file.uri} expands to ${sizeInBytes} bytes, over the limit of ${maxSizeBytes} bytes`,
      )
    }
  }

  const readWithinLimit = async () => {
    refuseOverLimit(file.size)

    const bytes = await file.arrayBuffer()

    refuseOverLimit(bytes.byteLength)

    return bytes
  }

  return {
    ...file,
    ...arrayBufferFileAccessors(readWithinLimit, file.encodingFormat),
  }
}
