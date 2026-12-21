import { activateLocale } from "../../../i18n/activateLocale"
import type { KoofrConnectorDocType, LinkDocTypeForSource } from "@oboku/shared"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(function createDownloadMocks() {
  return {
    download: vi.fn(),
    extractConnectorData: vi.fn(),
  }
})

vi.mock(
  "../../../connectors/useExtractConnectorData",
  function mockExtractConnectorData() {
    return {
      useExtractConnectorData: function useExtractConnectorData() {
        return { mutateAsync: mocks.extractConnectorData }
      },
    }
  },
)

vi.mock("../../../http/useDownload", function mockDownload() {
  return {
    useDownload: function useDownload() {
      return { mutateAsync: mocks.download }
    },
  }
})

import { DownloadBook } from "./DownloadBook"

const BOOK_BYTES = "epub bytes"
const MOUNT_ID = "4c1b5a3e-0000-4000-8000-000000000001"

const koofrConnector: KoofrConnectorDocType = {
  id: "koofr",
  type: "koofr",
  username: "reader@example.com",
  passwordAsSecretId: "koofr-secret",
}

const duneLink: LinkDocTypeForSource<"koofr"> = {
  _id: "link-dune",
  _rev: "1",
  rxdbMeta: { lwt: 0 },
  type: "koofr",
  data: {
    connectorId: koofrConnector.id,
    mountId: MOUNT_ID,
    filePath: "/Books/Dune (1965).epub",
  },
  book: "book-dune",
  rx_model: "link",
  modifiedAt: null,
  createdAt: "2026-12-01T00:00:00.000Z",
}

const renderDownloadBook = () => {
  const onError = vi.fn()
  const onResolve = vi.fn()

  render(
    <QueryClientProvider client={new QueryClient()}>
      <DownloadBook
        link={duneLink}
        onDownloadProgress={vi.fn()}
        onError={onError}
        onResolve={onResolve}
        signal={new AbortController().signal}
      />
    </QueryClientProvider>,
  )

  return { onError, onResolve }
}

describe("DownloadBook (Koofr)", () => {
  beforeAll(function activateEnglish() {
    return activateLocale("en")
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it("downloads the book from Koofr with the connector's email and app password, named after its file", async () => {
    mocks.extractConnectorData.mockResolvedValue({
      data: { ...koofrConnector, password: "koofr-app-password" },
    })
    mocks.download.mockResolvedValue({
      data: new Blob([BOOK_BYTES]),
      headers: {},
      status: 200,
      statusText: "OK",
    })

    const { onError, onResolve } = renderDownloadBook()

    await expect.poll(() => onResolve.mock.calls).toHaveLength(1)
    const result = onResolve.mock.lastCall?.[0]
    expect(result?.fileName).toBe("Dune (1965).epub")
    expect(await result?.data.text()).toBe(BOOK_BYTES)
    expect(mocks.download).toHaveBeenCalledWith(
      expect.objectContaining({
        url: `https://app.koofr.net/content/api/v2.1/mounts/${MOUNT_ID}/files/get?path=%2FBooks%2FDune+%281965%29.epub`,
        headers: {
          Authorization: `Basic ${btoa("reader@example.com:koofr-app-password")}`,
        },
      }),
    )
    expect(onError).not.toHaveBeenCalled()
  })

  it("asks to check the connector when Koofr refuses the app password", async () => {
    mocks.extractConnectorData.mockResolvedValue({
      data: { ...koofrConnector, password: "revoked-app-password" },
    })
    mocks.download.mockRejectedValue({
      status: 401,
      statusText: "Unauthorized",
      __xmlerror: true,
    })

    const { onError, onResolve } = renderDownloadBook()

    await expect.poll(() => onError.mock.calls).toHaveLength(1)
    expect(onError.mock.lastCall?.[0]).toEqual(
      new Error(
        "Koofr refused the app password. Check the email and app password of the connector.",
      ),
    )
    expect(onResolve).not.toHaveBeenCalled()
  })
})
