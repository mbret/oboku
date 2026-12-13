import { Injectable } from "@nestjs/common"
import {
  type LinkDocTypeForSource,
  ObokuErrorCode,
  ObokuSharedError,
} from "@oboku/shared"
import { toByteCount } from "../../http/contentLength.js"
import {
  toAnsweredStatus,
  toRemoteRequestKind,
} from "../../http/remoteRequestError.js"
import { downloadDriveFile, readDriveFileMetadata } from "./driveFiles.js"
import { GoogleConnectionService } from "./google-connection.service.js"

/** The codes of a Google connection that cannot mint a Drive token. */
const UNUSABLE_CONNECTION_CODES: ReadonlyArray<ObokuErrorCode> = [
  ObokuErrorCode.ERROR_PROVIDER_CONNECTION_NOT_CONFIGURED,
  ObokuErrorCode.ERROR_PROVIDER_CONNECTION_NOT_FOUND,
  ObokuErrorCode.ERROR_PROVIDER_CONNECTION_LOST,
]

/** Drive's answer to an access token that is no longer valid, such as one revoked. */
const isAccessTokenRefusal = (error: unknown) => toAnsweredStatus(error) === 401

/**
 * Drive, or the request to it, did not send a file. Its message holds no
 * access token.
 */
export class DriveFileError extends Error {
  /**
   * Drive limits the rate or the file's downloads: a later request may get
   * the file.
   */
  readonly isRateLimited: boolean
  /** The token may not read the file, or Drive does not find it. */
  readonly isFileUnreachable: boolean

  constructor(
    message: string,
    {
      isRateLimited,
      isFileUnreachable,
    }: { isRateLimited: boolean; isFileUnreachable: boolean },
  ) {
    super(message)
    this.name = "DriveFileError"
    this.isRateLimited = isRateLimited
    this.isFileUnreachable = isFileUnreachable
  }
}

/**
 * Throws the failure of a request to Drive about a file, for `.catch`.
 *
 * Once Drive answered the file's metadata, a 403 on its download is a limit,
 * on the rate or on the file's downloads: gaxios does not parse a streamed
 * answer, so `throwDriveFailure` reads no reason from it.
 */
const throwDriveFileError = ({ isFileReadable }: { isFileReadable: boolean }) =>
  function throwFailureOfDriveFile(error: unknown): never {
    const failureKind = toRemoteRequestKind(error)
    const status = toAnsweredStatus(error)
    const isForbidden = status === 403
    const isDownloadLimited = isForbidden && isFileReadable

    throw new DriveFileError(
      `${failureKind ?? "not a source failure"}, status ${status ?? "none"}`,
      {
        isRateLimited: failureKind === "rate-limited" || isDownloadLimited,
        isFileUnreachable: failureKind === "not-found" || isForbidden,
      },
    )
  }

/** Reads the Drive files of a user's books with the user's Google connection. */
@Injectable()
export class GoogleDriveFilesService {
  constructor(
    private readonly googleConnectionService: GoogleConnectionService,
  ) {}

  /**
   * Streams a book's Drive file, as Drive sends it. `size` is the length
   * Drive's download states, none when Drive compresses it; `expectedSize`
   * falls back to the size Drive's file metadata states, an estimate only:
   * the file can change between the two requests. None while the user has
   * no usable Google connection.
   *
   * @throws `DriveFileError` for a failure of Drive, of the request to it, or
   * of minting a token.
   */
  async streamConnectedFile({
    userId,
    link,
  }: {
    userId: number
    link: LinkDocTypeForSource<"DRIVE">
  }) {
    const readableFile = await this.checkFileReadable({ userId, link })

    if (!readableFile) return null

    const { accessToken, bookMetadata } = readableFile
    const { stream, size } = await downloadDriveFile({
      link,
      providerCredentials: { access_token: accessToken },
    }).catch(throwDriveFileError({ isFileReadable: true }))

    return {
      stream,
      size,
      expectedSize: size ?? toByteCount(bookMetadata?.size),
    }
  }

  /**
   * Drive's answer about the file, with the access token Drive accepted. It
   * tells a file the token cannot read from a limit, which a refused download
   * cannot: see `throwDriveFileError`. A token Drive refuses, such as one
   * revoked from the Google Account, is replaced once.
   */
  private async checkFileReadable({
    userId,
    link,
  }: {
    userId: number
    link: LinkDocTypeForSource<"DRIVE">
  }) {
    const readFileMetadata = async (accessToken: string) => {
      const { bookMetadata } = await readDriveFileMetadata({
        link,
        providerCredentials: { access_token: accessToken },
      })

      return { accessToken, bookMetadata }
    }
    const mintedAccessToken = await this.mintAccessToken({ userId })

    if (!mintedAccessToken) return null

    const firstAttempt = readFileMetadata(mintedAccessToken)
    const [firstOutcome] = await Promise.allSettled([firstAttempt])
    const isMintedAccessTokenRefused =
      firstOutcome.status === "rejected" &&
      isAccessTokenRefusal(firstOutcome.reason)

    if (!isMintedAccessTokenRefused) {
      return firstAttempt.catch(throwDriveFileError({ isFileReadable: false }))
    }

    const replacementAccessToken = await this.mintAccessToken({
      userId,
      refusedAccessToken: mintedAccessToken,
    })

    if (!replacementAccessToken) return null

    return readFileMetadata(replacementAccessToken).catch(
      throwDriveFileError({ isFileReadable: false }),
    )
  }

  /** None while the user has no usable Google connection. */
  private async mintAccessToken({
    userId,
    refusedAccessToken,
  }: {
    userId: number
    refusedAccessToken?: string
  }) {
    try {
      const { accessToken } =
        await this.googleConnectionService.mintAccessToken(userId, {
          refusedAccessToken,
        })

      return accessToken
    } catch (error) {
      const isConnectionUnusable =
        error instanceof ObokuSharedError &&
        UNUSABLE_CONNECTION_CODES.includes(error.code)

      if (isConnectionUnusable) return null

      throw new DriveFileError(
        `Minting a Drive token failed: ${error instanceof Error ? error.message : "unknown error"}`,
        { isRateLimited: false, isFileUnreachable: false },
      )
    }
  }
}
