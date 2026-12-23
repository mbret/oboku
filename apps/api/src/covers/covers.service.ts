import {
  Injectable,
  Logger,
  type OnModuleInit,
  StreamableFile,
} from "@nestjs/common"
import {
  type Archive,
  getArchiveFileRecordByUri,
} from "@prose-reader/archive-reader"
import axios from "axios"
import { defer, firstValueFrom, from, map, switchMap, tap } from "rxjs"
import sharp, { type SharpOptions } from "sharp"
import { AppConfigService } from "../config/AppConfigService.js"
import fs from "node:fs"
import path from "node:path"
import { CoversFsService } from "./covers-fs.service.js"
import { CoversS3Service } from "./covers-s3.service.js"
import { limitArchiveFileSize } from "../features/metadata/archives/limitArchiveFileSize.js"
import { getUserAddressRequestOptions } from "../http/userAddressAgents.js"
import { InMemoryTaskQueueService } from "../queue/in-memory-task-queue.service.js"

const WEBP_MIME_TYPE = "image/webp"
const JPEG_MIME_TYPE = "image/jpeg"

export const COVER_DELIVERY_FORMATS = [WEBP_MIME_TYPE, JPEG_MIME_TYPE]

/** For cover URLs that change whenever the cover does. */
export const IMMUTABLE_COVER_CACHE_CONTROL =
  "private, max-age=31536000, immutable"

const COVER_DELIVERY_QUEUE_NAME = "covers.findOne"

const COVER_FILE_MAX_SIZE_BYTES = 50 * 1024 * 1024

const COVER_DECODING_LIMITS: SharpOptions = {
  limitInputPixels: 100_000_000,
  failOn: "warning",
}

type DeliveryFormat = typeof WEBP_MIME_TYPE | typeof JPEG_MIME_TYPE

const isDeliveryFormat = (format: string): format is DeliveryFormat =>
  format === WEBP_MIME_TYPE || format === JPEG_MIME_TYPE

const resolveDeliveryFormat = (format?: string): DeliveryFormat =>
  format && isDeliveryFormat(format) ? format : WEBP_MIME_TYPE

const isUnsupportedImageFormatError = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  "message" in error &&
  error.message === "Input buffer contains unsupported image format"

export type StoredCover = {
  key: string
  sizeInBytes: number
  lastModifiedAt: string | null
}

@Injectable()
export class CoversService implements OnModuleInit {
  private readonly logger = new Logger(CoversService.name)
  private deliverablePlaceholders = new Map<DeliveryFormat, Promise<Buffer>>()

  constructor(
    public appConfig: AppConfigService,
    private fsService: CoversFsService,
    private s3Service: CoversS3Service,
    private taskQueueService: InMemoryTaskQueueService,
  ) {}

  onModuleInit() {
    this.taskQueueService.createQueue({
      name: COVER_DELIVERY_QUEUE_NAME,
      maxConcurrent: this.appConfig.QUEUE_COVERS_DELIVERY_MAX_CONCURRENT,
    })
  }

  private get backend() {
    return this.appConfig.COVERS_STORAGE_STRATEGY === "s3"
      ? this.s3Service
      : this.fsService
  }

  private getDeliverablePlaceholder(format: DeliveryFormat) {
    const alreadyEncoded = this.deliverablePlaceholders.get(format)

    if (alreadyEncoded) return alreadyEncoded

    const encodePlaceholder = (placeholder: Buffer) =>
      firstValueFrom(
        this.resizeCover(placeholder, {
          ...this.appConfig.COVERS_MAXIMUM_SIZE_FOR_DELIVERY,
          format,
        }),
      )

    const forgetFailedEncoding = (error: unknown) => {
      this.deliverablePlaceholders.delete(format)

      throw error
    }

    const encoding = fs.promises
      .readFile(path.join(this.appConfig.ASSETS_DIR, "cover-placeholder.jpg"))
      .then(encodePlaceholder)
      .catch(forgetFailedEncoding)

    this.deliverablePlaceholders.set(format, encoding)

    return encoding
  }

  private async isDeliverableAsIs(
    cover: Uint8Array<ArrayBufferLike>,
    format: DeliveryFormat,
  ) {
    if (format !== WEBP_MIME_TYPE) return false

    const maximumSize = this.appConfig.COVERS_MAXIMUM_SIZE_FOR_DELIVERY
    const metadata = await sharp(cover, COVER_DECODING_LIMITS).metadata()

    return (
      metadata.format === "webp" &&
      metadata.width <= maximumSize.width &&
      metadata.height <= maximumSize.height
    )
  }

  private async deliverStoredCover(
    cover: Uint8Array<ArrayBufferLike>,
    format: DeliveryFormat,
  ) {
    if (await this.isDeliverableAsIs(cover, format)) return cover

    return firstValueFrom(
      this.resizeCover(cover, {
        ...this.appConfig.COVERS_MAXIMUM_SIZE_FOR_DELIVERY,
        format,
      }),
    )
  }

  /**
   * Cover bytes ready to be sent as `format`, along with the format they are
   * in: a format the service cannot produce is served as webp. Stored covers
   * are already webp and capped at `COVERS_MAXIMUM_SIZE_FOR_STORAGE`, so they
   * are delivered as they are and only a format or size mismatch pays for a
   * re-encode.
   */
  getCoverForDelivery(id: string, format?: string) {
    const deliveryFormat = resolveDeliveryFormat(format)

    const deliverStoredCoverOrPlaceholder = (
      cover: Uint8Array<ArrayBufferLike> | null,
    ) =>
      cover
        ? this.deliverStoredCover(cover, deliveryFormat)
        : this.getDeliverablePlaceholder(deliveryFormat)

    const withDeliveryFormat = (cover: Uint8Array<ArrayBufferLike>) => ({
      cover,
      format: deliveryFormat,
    })

    return from(this.backend.getCover(id)).pipe(
      switchMap(deliverStoredCoverOrPlaceholder),
      map(withDeliveryFormat),
    )
  }

  /**
   * The cover as a response, encoded for delivery: the stored cover, else the
   * placeholder. Every route that sends covers goes through one queue, which
   * caps how many are encoded at once. Every request gets its own delivery,
   * two for the same cover included: a reading app asks for a cover's image
   * and thumbnail at once, and each response consumes its own stream.
   */
  deliverCover(objectKey: string, format?: string) {
    const coverFile$ = defer(() =>
      this.getCoverForDelivery(objectKey, format).pipe(
        map(function toInlineCoverFile(delivered) {
          return new StreamableFile(delivered.cover, {
            disposition: "inline",
            type: delivered.format,
          })
        }),
      ),
    )

    return this.taskQueueService.enqueue(
      COVER_DELIVERY_QUEUE_NAME,
      () => coverFile$,
    )
  }

  saveCover(cover: Uint8Array<ArrayBufferLike>, objectKey: string) {
    const resized$ = this.resizeCover(cover, {
      width: this.appConfig.COVERS_MAXIMUM_SIZE_FOR_STORAGE.width,
      height: this.appConfig.COVERS_MAXIMUM_SIZE_FOR_STORAGE.height,
      format: "image/webp",
    })

    return resized$.pipe(
      switchMap((resized) =>
        from(this.backend.saveCover(resized, objectKey)).pipe(
          tap(() => {
            const coverSize = Buffer.byteLength(resized)

            this.logger.debug(
              `Saved cover ${objectKey} with a size of ${(coverSize / 1024).toFixed(2)} KB`,
            )
          }),
        ),
      ),
    )
  }

  async saveCoverFromUrl(objectKey: string, url: string): Promise<boolean> {
    this.logger.log(`prepare to save cover ${objectKey}`)

    try {
      const response = await axios.get<ArrayBuffer>(url, {
        responseType: "arraybuffer",
        maxContentLength: COVER_FILE_MAX_SIZE_BYTES,
        ...getUserAddressRequestOptions(),
      })

      await firstValueFrom(
        this.saveCover(Buffer.from(response.data), objectKey),
      )

      this.logger.log(`cover ${objectKey} has been saved/updated`)

      return true
    } catch (error) {
      this.logger.error(error)

      return false
    }
  }

  async saveCoverFromArchive(
    objectKey: string,
    archive: Archive,
    coverLink: string,
  ): Promise<boolean> {
    this.logger.log(`prepare to save cover ${objectKey}`)

    try {
      const coverFile = getArchiveFileRecordByUri(archive, coverLink)

      if (!coverFile) {
        this.logger.warn(
          `archive has no file at ${coverLink} for cover ${objectKey}`,
        )

        return false
      }

      const cover = await limitArchiveFileSize(
        coverFile,
        COVER_FILE_MAX_SIZE_BYTES,
      ).arrayBuffer()

      await firstValueFrom(this.saveCover(Buffer.from(cover), objectKey))

      this.logger.log(`cover ${objectKey} has been saved/updated`)

      return true
    } catch (error) {
      if (isUnsupportedImageFormatError(error)) {
        this.logger.error(
          `It seems input is not a valid image. This can happens when for example the file is encrypted or something else went wrong during archive extraction`,
          error,
        )

        return false
      }

      this.logger.error(error)

      return false
    }
  }

  isCoverExist(objectKey: string) {
    return from(this.backend.isCoverExist(objectKey))
  }

  async deleteCovers(keys: string[]) {
    return this.backend.deleteCovers(keys)
  }

  async listStoredCovers(): Promise<StoredCover[]> {
    return this.backend.listStoredCovers()
  }

  getStorageLocation() {
    return this.backend.getStorageLocation()
  }

  resizeCover(
    cover: Uint8Array<ArrayBufferLike>,
    {
      height,
      width,
      format,
    }: { width: number; height: number; format: DeliveryFormat },
  ) {
    const resized = sharp(cover, COVER_DECODING_LIMITS).resize({
      width,
      height,
      fit: "inside",
      withoutEnlargement: true,
    })

    const converted =
      format === JPEG_MIME_TYPE
        ? resized.toFormat("jpeg").jpeg({
            force: true,
          })
        : resized.webp()

    return from(converted.toBuffer())
  }
}
