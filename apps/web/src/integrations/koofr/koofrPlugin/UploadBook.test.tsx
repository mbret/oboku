import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { activateLocale } from "../../../i18n/activateLocale"
import type { KoofrConnectorDocType } from "@oboku/shared"
import {
  MutationCache,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query"
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { beforeAll, afterEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(function createUploadMocks() {
  return {
    extractConnectorData: vi.fn(),
    useConnectors: vi.fn(),
  }
})

vi.mock("../../../connectors/useConnectors", function mockConnectors() {
  return { useConnectors: mocks.useConnectors }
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

import { UploadBook } from "./UploadBook"

const MOUNT_ID = "4c1b5a3e-0000-4000-8000-000000000001"

const koofrConnector: KoofrConnectorDocType = {
  id: "koofr-connector",
  type: "koofr",
  username: "reader@example.com",
  passwordAsSecretId: "koofr-secret",
}

const toFile = (name: string, type: "file" | "dir", contentType = "") => ({
  name,
  type,
  modified: 0,
  size: 0,
  contentType,
  tags: {},
})

const FILES_BY_PATH: Record<string, unknown[]> = {
  "/": [toFile("Books", "dir"), toFile("cover.jpg", "file", "image/jpeg")],
  "/Books": [toFile("Dune.epub", "file", "application/epub+zip")],
}

const serveKoofr = (placesResponse: () => Response) =>
  vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async function serveKoofrRequest(input) {
      const url = new URL(input instanceof Request ? input.url : String(input))

      if (url.pathname === "/api/v2.1/places") return placesResponse()

      return Response.json({
        files: FILES_BY_PATH[url.searchParams.get("path") ?? ""] ?? [],
      })
    })

const renderUploadBook = () => {
  const onClose = vi.fn()
  const onMutationError = vi.fn(function reportGlobalMutationError(
    _error: Error,
  ) {})
  const queryClient = new QueryClient({
    mutationCache: new MutationCache({ onError: onMutationError }),
  })

  render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <UploadBook
            onClose={onClose}
            requestPopup={async function grantPopup() {
              return true
            }}
            TagsSelector={function NoTagsSelector() {
              return null
            }}
            title="Add a book from Koofr"
          />
        </MemoryRouter>
      </QueryClientProvider>
    </I18nProvider>,
  )

  return { onClose, onMutationError }
}

beforeAll(function activateEnglish() {
  return activateLocale("en")
})

describe("UploadBook (Koofr)", () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
    vi.restoreAllMocks()
  })

  it("adds the books picked in a folder of a place, by place and path", async () => {
    mocks.useConnectors.mockReturnValue({ data: [koofrConnector] })
    mocks.extractConnectorData.mockResolvedValue({
      data: { ...koofrConnector, password: "koofr-app-password" },
    })
    serveKoofr(function servePlaces() {
      return Response.json({
        places: [{ id: MOUNT_ID, name: "Koofr", isPrimary: true }],
      })
    })
    const { onClose } = renderUploadBook()

    fireEvent.click(screen.getByRole("button", { name: "Connect" }))
    expect(
      await screen.findByText("Connected as reader@example.com"),
    ).toBeTruthy()
    fireEvent.click(await screen.findByText("Koofr"))
    fireEvent.click(await screen.findByText("Books"))
    const duneItem = (
      await screen.findAllByRole("treeitem", { name: /Dune\.epub/ })
    ).at(-1)

    if (!duneItem) throw new Error("Dune.epub is not in the tree")

    expect(screen.queryByText("cover.jpg")).toBeNull()

    fireEvent.click(within(duneItem).getByRole("checkbox", { hidden: true }))
    fireEvent.click(screen.getByRole("button", { name: "Add 1 book" }))

    expect(onClose).toHaveBeenCalledWith([
      {
        book: { metadata: [{ title: "Dune.epub", type: "link" }] },
        link: {
          type: "koofr",
          data: {
            connectorId: "koofr-connector",
            mountId: MOUNT_ID,
            filePath: "/Books/Dune.epub",
          },
        },
      },
    ])
  })

  it("asks to check the connector when Koofr refuses the app password", async () => {
    mocks.useConnectors.mockReturnValue({ data: [koofrConnector] })
    mocks.extractConnectorData.mockResolvedValue({
      data: { ...koofrConnector, password: "revoked-app-password" },
    })
    serveKoofr(function refuseAppPassword() {
      return new Response(null, { status: 401 })
    })
    const { onMutationError } = renderUploadBook()

    fireEvent.click(screen.getByRole("button", { name: "Connect" }))

    await waitFor(function waitForConnectFailure() {
      expect(onMutationError).toHaveBeenCalledTimes(1)
    })
    expect(onMutationError.mock.lastCall?.[0]?.message).toBe(
      "Koofr refused the app password. Check the email and app password of the connector.",
    )
  })
})
