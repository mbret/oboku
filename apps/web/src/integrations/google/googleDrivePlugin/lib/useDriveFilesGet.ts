import { from } from "rxjs"
import { useCallback } from "react"

type Params = NonNullable<Parameters<typeof gapi.client.drive.files.get>[0]>

type DriveFileGetResponse = Awaited<
  ReturnType<typeof gapi.client.drive.files.get>
>

type DriveResponseError = {
  body?: string
  headers?: DriveFileGetResponse["headers"]
  result?: {
    error?: {
      code?: number
      message?: string
      errors?: { reason?: string; message?: string }[]
    }
  }
  status?: number
  statusText?: string | null
}

export const isDriveResponseError = (
  response: unknown,
): response is DriveResponseError => {
  return (
    !!response &&
    typeof response === "object" &&
    "status" in response &&
    typeof response.status === "number"
  )
}

export const useDriveFilesGet = () => {
  return useCallback(
    (_gapi: typeof gapi, params: Params) =>
      from(_gapi.client.drive.files.get(params)),
    [],
  )
}
