import {
  StreamerFileDrmError,
  StreamerFileNotFoundError,
  StreamerFileNotSupportedError,
} from "../../errors/errors.shared"

export const STREAMER_FILE_NOT_SUPPORTED_STATUS = 415
const STREAMER_FILE_NOT_FOUND_STATUS = 404
/** 423 Locked: the book file has DRM. */
const STREAMER_FILE_DRM_STATUS = 423

export const onResourceError = (error: unknown) => {
  if (error instanceof StreamerFileNotSupportedError) {
    return new Response(error.message, {
      status: STREAMER_FILE_NOT_SUPPORTED_STATUS,
    })
  }
  if (error instanceof StreamerFileNotFoundError) {
    return new Response(error.message, {
      status: STREAMER_FILE_NOT_FOUND_STATUS,
    })
  }
  if (error instanceof StreamerFileDrmError) {
    return new Response(error.message, { status: STREAMER_FILE_DRM_STATUS })
  }

  console.error(error)

  return new Response(String(error), { status: 500 })
}

/**
 * The error that a streamer's error response stands for. A response of
 * another error comes back as it is.
 */
export const getStreamerResponseError = (response: Response) => {
  if (response.status === STREAMER_FILE_NOT_SUPPORTED_STATUS) {
    return new StreamerFileNotSupportedError(`FileNotSupportedError`)
  }
  if (response.status === STREAMER_FILE_NOT_FOUND_STATUS) {
    return new StreamerFileNotFoundError(`FileNotFoundError`)
  }
  if (response.status === STREAMER_FILE_DRM_STATUS) {
    return new StreamerFileDrmError(`FileDrmError`)
  }

  return response
}
