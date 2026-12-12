import { vi } from "vitest"
import { API_URL } from "../../../config"

export const NAS_URL = "https://nas.example.com"
export const NAS_SID = "dsm-session-id"

type FetchArgs = Parameters<typeof fetch>

const toRequestUrl = (input: FetchArgs[0]) =>
  new URL(input instanceof Request ? input.url : String(input))

const readRequestJson = async ([input, init]: FetchArgs) =>
  JSON.parse(
    input instanceof Request ? await input.clone().text() : String(init?.body),
  )

export const answerAsNas = (url: URL) =>
  url.pathname.endsWith("/webapi/auth.cgi")
    ? Response.json({ data: { sid: NAS_SID }, success: true })
    : new Response(null, { status: 404 })

export const stubNasAndApi = ({
  answerNasThroughServer = answerAsNas,
}: {
  answerNasThroughServer?: (url: URL) => Response
} = {}) => {
  const nas = vi.fn<typeof fetch>(async function answerFromNas(input) {
    return answerAsNas(toRequestUrl(input))
  })
  const api = vi.fn<typeof fetch>(async function answerThroughProxy(...args) {
    const isProxyRequest =
      toRequestUrl(args[0]).pathname === "/connectors/proxy"

    if (!isProxyRequest) return new Response(null, { status: 404 })

    const { url } = await readRequestJson(args)

    return answerNasThroughServer(new URL(url))
  })

  vi.stubGlobal("fetch", function routeByOrigin(...args: FetchArgs) {
    const isApiRequest =
      toRequestUrl(args[0]).origin === new URL(API_URL).origin

    return isApiRequest ? api(...args) : nas(...args)
  })

  return { api, nas }
}

export const readProxiedUrls = (api: ReturnType<typeof vi.fn<typeof fetch>>) =>
  Promise.all(
    api.mock.calls.map(async function readProxiedUrl(args) {
      const { url } = await readRequestJson(args)

      return new URL(url)
    }),
  )

export const readLastProxyRequest = (
  api: ReturnType<typeof vi.fn<typeof fetch>>,
) => {
  const lastCall = api.mock.lastCall

  if (!lastCall) throw new Error("No API request")

  return readRequestJson(lastCall)
}
