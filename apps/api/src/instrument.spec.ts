import { randomUUID } from "node:crypto"
import * as Sentry from "@sentry/nestjs"
import express from "express"
import request from "supertest"
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

const onEnvelope = vi.fn<(envelope: unknown) => void>()
const onEvent = vi.fn<(event: Sentry.Event) => void>()

describe("Sentry", () => {
  beforeAll(async function startSentry() {
    vi.stubEnv("SENTRY_DSN", "http://public@127.0.0.1:9/1")
    await import("./instrument.js")
    Sentry.getClient()?.on("beforeEnvelope", onEnvelope)
    Sentry.getClient()?.on("beforeSendEvent", onEvent)
  })

  beforeEach(() => {
    onEnvelope.mockClear()
    onEvent.mockClear()
  })

  it("gets the error and the trace of a request without its body", async () => {
    // Sentry sends the source lines near an error, so a password written
    // there would reach it.
    const password = randomUUID()
    const app = express()
    app.use(express.json())
    app.post("/datasources/sync", function reportError(_incoming, response) {
      Sentry.captureException(new Error("The sync failed"))
      response.json({})
    })

    await request(app).post("/datasources/sync").send({ password }).expect(200)
    await Sentry.flush()

    const sent = JSON.stringify(onEnvelope.mock.calls)
    expect(sent).toContain("The sync failed")
    expect(sent).toContain("http.server")
    expect(sent).not.toContain(password)
  })

  it("gets each of two equal errors, with its own tags", async () => {
    for (const dataSourceId of ["library-sync-a", "library-sync-b"]) {
      Sentry.captureException(new Error("The sync failed"), {
        tags: { dataSourceId },
      })
    }
    await Sentry.flush()

    const reportedIds = onEvent.mock.calls.map(
      ([event]) => event.tags?.dataSourceId,
    )
    expect(reportedIds.sort()).toEqual(["library-sync-a", "library-sync-b"])
  })

  it("gets an error without the URL of the requests before it", async () => {
    const key = randomUUID()
    await request(express()).get(`/api/opds/${key}`).expect(404)

    Sentry.captureException(new Error("The sync failed"))
    await Sentry.flush()

    expect(onEvent).toHaveBeenCalledOnce()
    expect(JSON.stringify(onEvent.mock.calls)).not.toContain(key)
  })
})
