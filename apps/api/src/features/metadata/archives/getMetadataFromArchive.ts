import { type FileMetadata, getBookMetadataFields } from "@oboku/shared"
import {
  type Archive,
  createArchive,
  resolveArchive,
} from "@prose-reader/archive-reader"
import { Logger } from "@nestjs/common"
import { limitArchiveFileSize } from "./limitArchiveFileSize.js"

const logger = new Logger("getMetadataFromArchive")

const METADATA_FILE_MAX_SIZE_BYTES = 10 * 1024 * 1024

const limitMetadataFileSizes = (archive: Archive): Archive =>
  createArchive({
    ...archive,
    records: archive.records.map((record) =>
      record.dir
        ? record
        : limitArchiveFileSize(record, METADATA_FILE_MAX_SIZE_BYTES),
    ),
  })

export const getMetadataFromArchive = async (
  archive: Archive,
): Promise<FileMetadata> => {
  const { version, metadata, mediaType, unreadableSources } =
    await resolveArchive(limitMetadataFileSizes(archive), {
      include: ["metadata"],
    })
  const fileMetadata: FileMetadata = {
    type: "file",
    version,
    contentType: mediaType,
    metadata,
  }
  const { title, isbn, googleVolumeId, coverLink } =
    getBookMetadataFields(fileMetadata)

  logger.log(
    `Extracted archive metadata (title=${title !== undefined}, isbn=${isbn !== undefined}, googleVolumeId=${googleVolumeId !== undefined}, cover=${coverLink !== undefined})`,
  )

  if (unreadableSources.length > 0) {
    logger.warn(
      `Archive carries metadata files it cannot parse, or over ${METADATA_FILE_MAX_SIZE_BYTES} bytes: ${unreadableSources.join(", ")}`,
    )
  }

  return fileMetadata
}
