import { once } from "node:events"
import {
  createServer,
  type IncomingHttpHeaders,
  type ServerResponse,
} from "node:http"
import type { AddressInfo } from "node:net"
import { type Type, ValidationPipe } from "@nestjs/common"
import { APP_FILTER, APP_GUARD } from "@nestjs/core"
import { JwtService } from "@nestjs/jwt"
import { Test } from "@nestjs/testing"
import { onTestFinished, vi } from "vitest"
import { InstanceConfigService } from "../../../admin/instance-config/instance-config.service.js"
import { AuthGuard, type TokenPayload } from "../../../auth/auth.guard.js"
import { AppConfigService } from "../../../config/AppConfigService.js"
import { SecretsService } from "../../../config/SecretsService.js"
import { ProxiedDownloadUsagePostgresService } from "../../../features/postgres/proxied-download-usage-postgres.service.js"
import { ObokuErrorFilter } from "../../../http/obokuErrorFilter.js"
import { ProxiedDownloadQuotaService } from "../../../quotas/proxied-download-quota.service.js"

export type DsmParams = Record<string, string>

const isPortAddress = (
  address: string | AddressInfo | null,
): address is AddressInfo => typeof address === "object" && address !== null

export function answerJson(response: ServerResponse, payload: unknown) {
  response.writeHead(200, { "content-type": "application/json" })
  response.end(JSON.stringify(payload))
}

/**
 * A NAS on 127.0.0.1 that gives every request to `answer`. It records the
 * query and headers of each request, and closes when the test finishes.
 */
export async function startNas(
  answer: (params: DsmParams, response: ServerResponse) => void,
) {
  const receiveRequest =
    vi.fn<(params: DsmParams, headers: IncomingHttpHeaders) => void>()

  const server = createServer(function answerAsDsm(request, response) {
    const params = Object.fromEntries(
      new URL(request.url ?? "", "http://nas").searchParams,
    )

    receiveRequest(params, request.headers)
    answer(params, response)
  }).listen(0, "127.0.0.1")

  onTestFinished(async function closeServer() {
    server.closeAllConnections()
    server.close()
    await once(server, "close")
  })

  await once(server, "listening")

  const address = server.address()

  if (!isPortAddress(address)) throw new Error("Not listening on a port")

  return { url: `http://127.0.0.1:${address.port}`, receiveRequest }
}

export const READER_SESSION = "reader-session"

export const readerTokenPayload: TokenPayload = {
  name: "reader@example.com",
  sub: "reader@example.com",
  userId: 1,
  "couchdb.roles": [],
}

/**
 * The app of a Synology `controller`, with the reader's session and the
 * proxied download quotas of `quotaUsage`.
 */
export async function createSynologyRoutesApp({
  controller,
  quotaUsage,
}: {
  controller: Type<unknown>
  quotaUsage: Pick<
    ProxiedDownloadUsagePostgresService,
    "reserveWithinQuotas" | "adjust"
  >
}) {
  const module = await Test.createTestingModule({
    controllers: [controller],
    providers: [
      ProxiedDownloadQuotaService,
      {
        provide: AppConfigService,
        useValue: {
          DOWNLOAD_MAX_DURATION_MS: 60_000,
          DOWNLOAD_MAX_SOURCE_IDLE_MS: 60_000,
        },
      },
      { provide: ProxiedDownloadUsagePostgresService, useValue: quotaUsage },
      {
        provide: InstanceConfigService,
        useValue: {
          getConfig: () => ({
            value: {
              proxiedDownloadBytesMaxPerMonth: 500 * 1000 ** 3,
              proxiedDownloadUserQuota: { type: "percentage", percent: 5 },
            },
          }),
        },
      },
      { provide: APP_GUARD, useClass: AuthGuard },
      { provide: APP_FILTER, useClass: ObokuErrorFilter },
      {
        provide: JwtService,
        useValue: {
          verifyAsync: async (token: string) => {
            if (token !== READER_SESSION) throw new Error("no session")

            return readerTokenPayload
          },
        },
      },
      {
        provide: SecretsService,
        useValue: { getJwtPublicKey: async () => "public key" },
      },
    ],
  }).compile()

  const app = module.createNestApplication({ logger: false })
  app.useGlobalPipes(new ValidationPipe())
  await app.init()

  return app
}
