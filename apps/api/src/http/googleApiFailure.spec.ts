import { inspect } from "node:util"
import { Common } from "googleapis"
import { describe, expect, it } from "vitest"
import { throwDriveFailure } from "./googleApiFailure.js"

const ACCESS_TOKEN = "ya29.drive-access-token"

const createDriveRequestConfig = (responseType: "json" | "stream") => ({
  url: new URL("https://www.googleapis.com/drive/v3/files/file-id"),
  headers: new Headers({ Authorization: `Bearer ${ACCESS_TOKEN}` }),
  responseType,
})

/**
 * The error gaxios throws when Drive answers `status`. gaxios reads the body
 * of a failed answer first: it parses a JSON answer, and keeps a streamed
 * one as text.
 */
const createDriveRefusal = async ({
  status,
  reason,
  responseType = "json",
}: {
  status: number
  reason?: string
  responseType?: "json" | "stream"
}) => {
  const config = createDriveRequestConfig(responseType)
  const answer = new Response(
    JSON.stringify({ error: { code: status, errors: [{ reason }] } }),
    { status },
  )
  const body = await answer.text()
  const data = responseType === "stream" ? body : JSON.parse(body)

  return new Common.GaxiosError(
    `Request failed with status code ${status}`,
    config,
    Object.assign(answer, { config, data }),
  )
}

const catchDriveFailure = (error: unknown) =>
  Promise.reject(error).catch(throwDriveFailure)

describe("throwDriveFailure", () => {
  it.each([
    {
      failure: "a file Drive does not find",
      refusal: { status: 404, reason: "notFound" },
      kind: "not-found",
    },
    {
      failure: "a file the token may not read",
      refusal: { status: 403, reason: "insufficientFilePermissions" },
      kind: "refused",
    },
    {
      failure: "a rate limit that Drive answers with 403",
      refusal: { status: 403, reason: "userRateLimitExceeded" },
      kind: "rate-limited",
    },
    {
      failure: "a refused download, whose reason gaxios does not parse",
      refusal: {
        status: 403,
        reason: "userRateLimitExceeded",
        responseType: "stream" as const,
      },
      kind: "refused",
    },
    {
      failure: "a failing Drive",
      refusal: { status: 500, reason: "backendError" },
      kind: "error-status",
    },
  ])(
    "reads $failure from the status and reason Drive answered",
    async ({ refusal, kind }) => {
      const failing = catchDriveFailure(await createDriveRefusal(refusal))

      await expect(failing).rejects.toMatchObject({
        kind,
        status: refusal.status,
      })
    },
  )

  it("reads a request Drive did not answer as no answer", async () => {
    const unanswered = new Common.GaxiosError(
      "getaddrinfo ENOTFOUND www.googleapis.com",
      createDriveRequestConfig("json"),
      undefined,
      Object.assign(new Error("getaddrinfo ENOTFOUND www.googleapis.com"), {
        code: "ENOTFOUND",
      }),
    )

    await expect(catchDriveFailure(unanswered)).rejects.toMatchObject({
      kind: "no-answer",
      status: undefined,
    })
  })

  it("keeps the access token of the request out of the failure", async () => {
    const failure = await catchDriveFailure(
      await createDriveRefusal({ status: 401, reason: "authError" }),
    ).catch((error: unknown) => error)

    expect(inspect(failure, { depth: Infinity })).not.toContain(ACCESS_TOKEN)
  })

  it("passes on an error that is not gaxios's unchanged", async () => {
    const bug = new TypeError("Cannot read properties of undefined")

    await expect(catchDriveFailure(bug)).rejects.toBe(bug)
  })
})
