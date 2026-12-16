import { createApiClient } from "@oboku/shared"
import type { HttpApiClientWeb } from "../../../../http"
import { HttpClientError } from "../../../../http/httpClient.shared"

/**
 * An HTTP client whose `sdkClient` sends each request to `fetch`, and throws
 * the app's `HttpClientError` for an answer that is not ok.
 */
export const createTestHttpClientApi = ({
  baseUrl = "https://api.oboku.test",
  fetch,
}: {
  baseUrl?: string
  fetch: (input: RequestInfo | URL) => Promise<Response>
}) =>
  // The Synology screens only call oboku's API through `sdkClient`. The double
  // cast lets a client on a stubbed fetch stand in for the full client.
  ({
    sdkClient: createApiClient({
      baseUrl,
      throwOnError: true,
      fetch: async function sendAsTheApp(input: RequestInfo | URL) {
        const response = await fetch(input)

        if (response.ok) return response

        throw new HttpClientError(
          {
            response,
            data: await response.clone().json(),
            status: response.status,
            statusText: response.statusText,
            headers: {},
            config: { input },
          },
          undefined,
        )
      },
    }),
  }) as unknown as HttpApiClientWeb
