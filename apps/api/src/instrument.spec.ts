import { randomUUID } from "node:crypto"
import * as Sentry from "@sentry/nestjs"
import express from "express"
import request from "supertest"
import { expect, it, vi } from "vitest"

it("sends Sentry the error and the trace of a request without its body", async () => {
  // Sentry sends the source lines around an error, so it would also send a
  // password written in this file.
  const password = randomUUID()
  vi.stubEnv("SENTRY_DSN", "http://public@127.0.0.1:9/1")
  await import("./instrument.js")
  const onEnvelope = vi.fn<(envelope: unknown) => void>()
  Sentry.getClient()?.on("beforeEnvelope", onEnvelope)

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
