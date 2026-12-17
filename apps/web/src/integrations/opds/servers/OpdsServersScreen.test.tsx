import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { activateLocale } from "../../../i18n/activateLocale"
import {
  links,
  type OpdsServerDto,
  type OpdsServerPasswordResponseDto,
} from "@oboku/shared"
import {
  onlineManager,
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
import {
  beforeAll,
  afterEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from "vitest"
import { DialogProvider } from "../../../common/dialogs/DialogProvider"
import { dialogSignal } from "../../../common/dialogs/state"
import { HttpClientApiContext } from "../../../http"
import type { HttpApiClientWeb } from "../../../http/HttpClientApi.web"
import {
  clearActiveProfileId,
  setActiveProfileId,
} from "../../../profiles/active/activeProfileId"
import { OpdsServersScreen } from "./OpdsServersScreen"

vi.mock("../../../auth/useIsAuthenticated", function mockIsAuthenticated() {
  return { useIsAuthenticated: () => true }
})

vi.mock("../../../config/useConfig", function mockConfig() {
  return {
    useConfig: () => ({
      data: { API_OPDS_URL: "https://api.oboku.test/opds" },
    }),
  }
})

const COMICS: OpdsServerDto = {
  id: 1,
  slug: "calm-snails-dream",
  name: "Comics",
  username: "reader@example.com",
  createdAt: "2026-01-01T00:00:00.000Z",
}

const NOVELS: OpdsServerDto = {
  id: 2,
  slug: "brave-foxes-run",
  name: "Novels",
  username: "reader@example.com",
  createdAt: "2026-02-01T00:00:00.000Z",
}

const POETRY: OpdsServerDto = {
  id: 3,
  slug: "quiet-owls-sing",
  name: "Poetry",
  username: "reader@example.com",
  createdAt: "2026-03-01T00:00:00.000Z",
}

const withPassword = (
  server: OpdsServerDto,
  password: string,
): { data: OpdsServerPasswordResponseDto } => ({
  data: { server, password },
})

/** Answers each list request with the next list, then keeps the last one. */
const listing = (...serverLists: OpdsServerDto[][]) => {
  const listServers = vi.fn().mockResolvedValue({ data: serverLists.at(-1) })

  for (const servers of serverLists.slice(0, -1)) {
    listServers.mockResolvedValueOnce({ data: servers })
  }

  return listServers
}

const renderScreen = (listServers: Mock) => {
  const api = {
    get: vi.fn(function answerByUrl(options: { url: string }) {
      if (options.url === "/provider-connections/connectors") {
        return Promise.resolve({ data: { connections: [] } })
      }

      return listServers(options)
    }),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn().mockResolvedValue({ data: { ok: true } }),
  }
  // test double: the screen only calls the generated client's HTTP methods
  const client = { sdkClient: api } as unknown as HttpApiClientWeb
  const queryClient = new QueryClient({
    defaultOptions: { queries: { gcTime: 0, retry: false } },
  })

  setActiveProfileId("profile")
  render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <HttpClientApiContext.Provider value={client}>
          <MemoryRouter>
            <DialogProvider>
              <OpdsServersScreen />
            </DialogProvider>
          </MemoryRouter>
        </HttpClientApiContext.Provider>
      </QueryClientProvider>
    </I18nProvider>,
  )

  return api
}

const findServerSection = async (name: string) =>
  within(await screen.findByRole("group", { name }))

const fieldValues = (name: string) =>
  screen
    .getAllByRole<HTMLInputElement>("textbox", { name })
    .map((field) => field.value)

const confirmDialog = async (action: string) => {
  fireEvent.click(await screen.findByRole("button", { name: action }))
  await waitFor(() => {
    expect(screen.queryByRole("dialog")).toBeNull()
  })
}

beforeAll(function activateEnglish() {
  return activateLocale("en")
})

describe("OpdsServersScreen", () => {
  afterEach(() => {
    cleanup()
    dialogSignal.update([])
    clearActiveProfileId()
    onlineManager.setOnline(true)
  })

  it("lists the newest server first, with the catalog URLs and username a reading app signs in with", async () => {
    renderScreen(listing([COMICS, NOVELS]))

    await screen.findByRole("group", { name: "Novels" })

    expect(fieldValues("OPDS 1.2 catalog URL")).toEqual([
      "https://api.oboku.test/opds/brave-foxes-run",
      "https://api.oboku.test/opds/calm-snails-dream",
    ])
    expect(fieldValues("OPDS 2.0 catalog URL")).toEqual([
      "https://api.oboku.test/opds/brave-foxes-run/v2",
      "https://api.oboku.test/opds/calm-snails-dream/v2",
    ])
    expect(fieldValues("Username")).toEqual([
      "reader@example.com",
      "reader@example.com",
    ])
    expect(screen.queryByRole("textbox", { name: "Password" })).toBeNull()
  })

  it("points to the download quota its downloads count towards", async () => {
    renderScreen(listing([]))

    const quotaLink = await screen.findByRole<HTMLAnchorElement>("link", {
      name: "download quota",
    })

    expect(quotaLink.getAttribute("href")).toBe("/profile/quotas")
  })

  it("links to the guide on setting up a reading app, in a new tab", async () => {
    renderScreen(listing([]))

    const guideLink = await screen.findByRole<HTMLAnchorElement>("link", {
      name: /Read the guide/,
    })

    expect(guideLink.getAttribute("href")).toBe(
      links.documentationOpdsServersReadingApp,
    )
    expect(guideLink.getAttribute("target")).toBe("_blank")
  })

  it("shows what the catalogs list", async () => {
    renderScreen(listing([]))

    expect(await screen.findByText("Sources set up")).toBeTruthy()
  })

  it("says when the user has no server yet", async () => {
    renderScreen(listing([]))

    expect(
      await screen.findByText("You do not have any OPDS servers right now."),
    ).not.toBeNull()
  })

  it("tells a list that failed to load apart from an empty one, and creates nothing", async () => {
    renderScreen(vi.fn().mockRejectedValue(new Error("Network down")))

    expect(
      await screen.findByText(
        "Something went wrong while loading your OPDS servers. Please try again later.",
      ),
    ).not.toBeNull()
    expect(
      screen.queryByText("You do not have any OPDS servers right now."),
    ).toBeNull()
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Create a server" })
        .disabled,
    ).toBe(true)
  })

  it("says when the list cannot load while the browser is offline", async () => {
    onlineManager.setOnline(false)
    renderScreen(listing([COMICS]))

    expect(
      await screen.findByText("Your OPDS servers can't be loaded right now."),
    ).not.toBeNull()
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Create a server" })
        .disabled,
    ).toBe(true)
  })

  it("shows the password of the server it creates", async () => {
    const api = renderScreen(listing([COMICS], [COMICS, NOVELS]))
    api.post.mockResolvedValue(withPassword(NOVELS, "k7mq-x2fp-9dwa-hc4n"))

    await findServerSection("Comics")
    fireEvent.click(screen.getByRole("button", { name: "Create a server" }))

    const novels = await findServerSection("Novels")

    expect(
      (
        await novels.findByRole<HTMLInputElement>("textbox", {
          name: "Password",
        })
      ).value,
    ).toBe("k7mq-x2fp-9dwa-hc4n")
    expect(api.post).toHaveBeenCalledWith(
      expect.objectContaining({ url: "/opds-servers" }),
    )
  })

  it("keeps the password of every server it creates, even after a creation fails", async () => {
    const api = renderScreen(
      listing([COMICS], [COMICS, NOVELS], [COMICS, NOVELS, POETRY]),
    )
    const failedCreation = Promise.withResolvers<never>()
    api.post
      .mockResolvedValueOnce(withPassword(NOVELS, "k7mq-x2fp-9dwa-hc4n"))
      .mockReturnValueOnce(failedCreation.promise)
      .mockResolvedValueOnce(withPassword(POETRY, "p3rt-h8vb-2kca-wq6e"))

    await findServerSection("Comics")
    const createButton = screen.getByRole<HTMLButtonElement>("button", {
      name: "Create a server",
    })
    fireEvent.click(createButton)
    const novels = await findServerSection("Novels")
    await novels.findByDisplayValue("k7mq-x2fp-9dwa-hc4n")
    fireEvent.click(createButton)
    await waitFor(() => {
      expect(createButton.disabled).toBe(true)
    })

    expect(novels.getByDisplayValue("k7mq-x2fp-9dwa-hc4n")).not.toBeNull()

    failedCreation.reject(new Error("Network down"))
    await waitFor(() => {
      expect(createButton.disabled).toBe(false)
    })

    expect(novels.getByDisplayValue("k7mq-x2fp-9dwa-hc4n")).not.toBeNull()

    fireEvent.click(createButton)
    const poetry = await findServerSection("Poetry")
    await poetry.findByDisplayValue("p3rt-h8vb-2kca-wq6e")

    expect(fieldValues("Password")).toEqual([
      "p3rt-h8vb-2kca-wq6e",
      "k7mq-x2fp-9dwa-hc4n",
    ])
  })

  it("shows each new password with its server, even when the requests overlap", async () => {
    const api = renderScreen(listing([COMICS, NOVELS]))
    const comicsPassword =
      Promise.withResolvers<ReturnType<typeof withPassword>>()
    api.post
      .mockReturnValueOnce(comicsPassword.promise)
      .mockResolvedValueOnce(withPassword(NOVELS, "p3rt-h8vb-2kca-wq6e"))

    const comics = await findServerSection("Comics")
    fireEvent.click(
      comics.getByRole("button", { name: "Generate a new password" }),
    )
    await confirmDialog("Generate")
    const novels = await findServerSection("Novels")
    fireEvent.click(
      novels.getByRole("button", { name: "Generate a new password" }),
    )
    await confirmDialog("Generate")

    expect(
      (
        await novels.findByRole<HTMLInputElement>("textbox", {
          name: "Password",
        })
      ).value,
    ).toBe("p3rt-h8vb-2kca-wq6e")

    comicsPassword.resolve(withPassword(COMICS, "k7mq-x2fp-9dwa-hc4n"))

    expect(
      (
        await comics.findByRole<HTMLInputElement>("textbox", {
          name: "Password",
        })
      ).value,
    ).toBe("k7mq-x2fp-9dwa-hc4n")
    expect(fieldValues("Password")).toEqual([
      "p3rt-h8vb-2kca-wq6e",
      "k7mq-x2fp-9dwa-hc4n",
    ])
    expect(api.post).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "/opds-servers/{id}/password",
        path: { id: COMICS.id },
      }),
    )
  })

  it("stops showing a created password once its server is asked for a new one", async () => {
    const api = renderScreen(listing([COMICS], [COMICS, NOVELS]))
    const secondNewPassword =
      Promise.withResolvers<ReturnType<typeof withPassword>>()
    api.post
      .mockResolvedValueOnce(withPassword(NOVELS, "k7mq-x2fp-9dwa-hc4n"))
      .mockResolvedValueOnce(withPassword(NOVELS, "p3rt-h8vb-2kca-wq6e"))
      .mockReturnValueOnce(secondNewPassword.promise)

    await findServerSection("Comics")
    fireEvent.click(screen.getByRole("button", { name: "Create a server" }))
    const novels = await findServerSection("Novels")
    await novels.findByDisplayValue("k7mq-x2fp-9dwa-hc4n")
    fireEvent.click(
      novels.getByRole("button", { name: "Generate a new password" }),
    )
    await confirmDialog("Generate")
    await novels.findByDisplayValue("p3rt-h8vb-2kca-wq6e")
    fireEvent.click(
      novels.getByRole("button", { name: "Generate a new password" }),
    )
    await confirmDialog("Generate")
    await waitFor(() => {
      expect(
        novels.getByRole<HTMLButtonElement>("button", {
          name: "Generate a new password",
        }).disabled,
      ).toBe(true)
    })

    expect(novels.queryByRole("textbox", { name: "Password" })).toBeNull()

    secondNewPassword.reject(new Error("Network down"))

    await waitFor(() => {
      expect(
        novels.getByRole<HTMLButtonElement>("button", {
          name: "Generate a new password",
        }).disabled,
      ).toBe(false)
    })
    expect(novels.queryByRole("textbox", { name: "Password" })).toBeNull()
  })

  it("renames a server to the trimmed name, once it is not blank", async () => {
    const api = renderScreen(
      listing([COMICS], [{ ...COMICS, name: "Bedtime" }]),
    )
    api.patch.mockResolvedValue({ data: { ...COMICS, name: "Bedtime" } })

    const comics = await findServerSection("Comics")
    fireEvent.click(comics.getByRole("button", { name: "Rename" }))
    const dialog = within(await screen.findByRole("dialog"))
    const nameField = dialog.getByRole("textbox", { name: "Name" })

    fireEvent.change(nameField, { target: { value: "   " } })
    expect(
      dialog.getByRole<HTMLButtonElement>("button", { name: "Save" }).disabled,
    ).toBe(true)

    fireEvent.change(nameField, { target: { value: " Bedtime " } })
    fireEvent.click(dialog.getByRole("button", { name: "Save" }))

    expect(await screen.findByRole("group", { name: "Bedtime" })).not.toBeNull()
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
    expect(api.patch).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "/opds-servers/{id}",
        path: { id: COMICS.id },
        body: { name: "Bedtime" },
      }),
    )
  })

  it("deletes a server only once its deletion is confirmed", async () => {
    const api = renderScreen(listing([COMICS], []))

    const comics = await findServerSection("Comics")
    fireEvent.click(comics.getByRole("button", { name: "Delete" }))
    await confirmDialog("Cancel")

    expect(api.delete).not.toHaveBeenCalled()

    fireEvent.click(comics.getByRole("button", { name: "Delete" }))
    const dialog = within(await screen.findByRole("dialog"))
    fireEvent.click(dialog.getByRole("button", { name: "Delete" }))

    await waitFor(() => {
      expect(screen.queryByRole("group", { name: "Comics" })).toBeNull()
    })
    expect(api.delete).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "/opds-servers/{id}",
        path: { id: COMICS.id },
      }),
    )
  })
})
