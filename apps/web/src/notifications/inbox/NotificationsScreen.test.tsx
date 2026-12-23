import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import type {
  AdminBroadcastNotificationDto,
  NotificationsListData,
  NotificationsListResponse,
} from "@oboku/shared"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { HttpClientApiContext } from "../../http"
import type { HttpApiClientWeb } from "../../http/HttpClientApi.web"
import { activateLocale } from "../../i18n/activateLocale"
import {
  clearActiveProfileId,
  setActiveProfileId,
} from "../../profiles/active/activeProfileId"
import {
  createInboxNotificationsQueryOptions,
  inboxNotificationsQueryKey,
} from "./queryKeys"
import { NotificationsScreen } from "./NotificationsScreen"

const { useIsAuthenticated } = vi.hoisted(function createAuthenticationMock() {
  return { useIsAuthenticated: vi.fn(() => true) }
})

vi.mock("../../auth/useIsAuthenticated", function mockIsAuthenticated() {
  return { useIsAuthenticated }
})

vi.mock("./useLocalNotifications", function mockLocalNotifications() {
  return { useLocalNotifications: () => [] }
})

const PROFILE_ID = "profile"
const PAGE_SIZE = 10
const NEWEST_ID = 25
const LAST_ID_OF_FIRST_PAGE = 16
const LAST_ID_OF_SECOND_PAGE = 6
const OLDEST_ID = 1

const createNotification = (id: number): AdminBroadcastNotificationDto => ({
  id,
  kind: "admin_broadcast",
  data: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  severity: "info",
  title: `Notification ${id}`,
  body: null,
  seenAt: null,
  archivedAt: null,
})

const listPage = ({
  cursor = NEWEST_ID + 1,
}: NonNullable<NotificationsListData["query"]>): NotificationsListResponse => {
  const newestId = cursor - 1
  const lastId = Math.max(OLDEST_ID, cursor - PAGE_SIZE)

  return {
    notifications: Array.from({ length: cursor - lastId }, (_, index) =>
      createNotification(newestId - index),
    ),
    nextCursor: lastId === OLDEST_ID ? null : lastId,
  }
}

/** Lets the screen render the pending request first, as a network request does. */
const waitForNextTask = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve)
  })

const createRequestPageMock = () =>
  vi.fn(async function answerWithPage(
    query: NonNullable<NotificationsListData["query"]>,
  ) {
    await waitForNextTask()

    return listPage(query)
  })

const renderScreen = ({
  requestPage = createRequestPageMock(),
  cachedPage,
}: {
  requestPage?: ReturnType<typeof createRequestPageMock>
  cachedPage?: NotificationsListResponse
} = {}) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const post = vi.fn()
  // test double: the screen only calls the generated client's GET and POST
  const client = {
    sdkClient: {
      get: async ({
        url,
        query = {},
      }: Pick<NotificationsListData, "query"> & { url: string }) =>
        url === "/notifications/inbox"
          ? { data: await requestPage(query) }
          : { data: { count: NEWEST_ID } },
      post,
    },
  } as unknown as HttpApiClientWeb

  if (cachedPage) {
    queryClient.setQueryData(
      createInboxNotificationsQueryOptions({
        httpClientApi: client,
        profileId: PROFILE_ID,
      }).queryKey,
      { pages: [cachedPage], pageParams: [{}] },
    )
  }

  setActiveProfileId(PROFILE_ID)
  render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <HttpClientApiContext.Provider value={client}>
          <MemoryRouter>
            <div style={{ display: "flex", height: 400 }}>
              <NotificationsScreen />
            </div>
          </MemoryRouter>
        </HttpClientApiContext.Provider>
      </QueryClientProvider>
    </I18nProvider>,
  )

  return { requestPage, post, queryClient }
}

const scrollPastNotification = async (id: number) => {
  await screen.findByText(`Notification ${id}`)
  screen.getByText("Loading notifications…").scrollIntoView()
}

/**
 * New observers give their first report in the order they were created, so an
 * observer that the inbox has just created has reported once this one does.
 */
const waitForIntersectionReports = async (element: Element) => {
  const { promise, resolve } = Promise.withResolvers<void>()
  const observer = new IntersectionObserver(function onReport() {
    resolve()
  })

  observer.observe(element)
  await promise
  observer.disconnect()
}

beforeAll(function activateEnglish() {
  return activateLocale("en")
})

describe("NotificationsScreen", () => {
  afterEach(() => {
    cleanup()
    clearActiveProfileId()
    useIsAuthenticated.mockReturnValue(true)
  })

  it("loads the older notifications each time the end of the inbox is in view", async () => {
    const { requestPage } = renderScreen()

    await screen.findByText(`Notification ${LAST_ID_OF_FIRST_PAGE}`)
    await waitForIntersectionReports(screen.getByText("Loading notifications…"))
    expect(requestPage.mock.calls).toEqual([[{}]])

    await scrollPastNotification(LAST_ID_OF_FIRST_PAGE)
    await scrollPastNotification(LAST_ID_OF_SECOND_PAGE)
    await screen.findByText(`Notification ${OLDEST_ID}`)

    expect(screen.queryByText("Loading notifications…")).toBeNull()
    expect(requestPage.mock.calls).toEqual([
      [{}],
      [{ cursor: LAST_ID_OF_FIRST_PAGE }],
      [{ cursor: LAST_ID_OF_SECOND_PAGE }],
    ])
  })

  it("removes an older notification as soon as the user archives it", async () => {
    const { post } = renderScreen()
    post.mockReturnValue(new Promise(() => {}))

    await scrollPastNotification(LAST_ID_OF_FIRST_PAGE)

    await screen.findByText(`Notification ${LAST_ID_OF_SECOND_PAGE}`)

    const cards = screen.getAllByRole("alert")
    const olderCard = cards.find((card) =>
      within(card).queryByText(`Notification ${LAST_ID_OF_SECOND_PAGE}`),
    )

    if (!olderCard) throw new Error("The older notification has no card")

    fireEvent.click(within(olderCard).getByRole("button", { name: "archive" }))

    await waitFor(function expectNotificationRemoved() {
      expect(
        screen.queryByText(`Notification ${LAST_ID_OF_SECOND_PAGE}`),
      ).toBeNull()
    })
    expect(
      screen.getByText(`Notification ${LAST_ID_OF_SECOND_PAGE + 1}`),
    ).toBeTruthy()
    expect(screen.getByText(`Notification ${NEWEST_ID}`)).toBeTruthy()
  })

  it("stops at a page that fails to load, until the inbox loads again", async () => {
    const { requestPage, queryClient } = renderScreen()

    await screen.findByText(`Notification ${LAST_ID_OF_FIRST_PAGE}`)
    requestPage.mockImplementationOnce(async function failToAnswer() {
      await waitForNextTask()

      throw new Error("The page did not load")
    })
    await scrollPastNotification(LAST_ID_OF_FIRST_PAGE)

    await waitForIntersectionReports(
      await screen.findByText(/Something went wrong/),
    )
    expect(requestPage).toHaveBeenCalledTimes(2)
    expect(
      screen.getByRole("button", { name: "Mark all read" }),
    ).toHaveProperty("disabled", false)

    await act(() =>
      queryClient.refetchQueries({
        queryKey: inboxNotificationsQueryKey(PROFILE_ID),
      }),
    )
    await screen.findByText(`Notification ${LAST_ID_OF_SECOND_PAGE}`)

    expect(screen.queryByText(/Something went wrong/)).toBeNull()
    expect(requestPage.mock.calls).toEqual([
      [{}],
      [{ cursor: LAST_ID_OF_FIRST_PAGE }],
      [{}],
      [{ cursor: LAST_ID_OF_FIRST_PAGE }],
    ])
  })
  it("goes on to the next page when a page holds no notification", async () => {
    const requestPage = createRequestPageMock()
      .mockResolvedValueOnce({
        notifications: [],
        nextCursor: LAST_ID_OF_FIRST_PAGE,
      })
      .mockReturnValueOnce(new Promise(() => {}))

    renderScreen({ requestPage })

    await waitFor(function expectNextPageRequest() {
      expect(requestPage).toHaveBeenLastCalledWith({
        cursor: LAST_ID_OF_FIRST_PAGE,
      })
    })

    expect(screen.queryByText(/You do not have any notifications/)).toBeNull()
  })

  it("requests no older notifications while the session is expired", async () => {
    useIsAuthenticated.mockReturnValue(false)

    const { requestPage } = renderScreen({
      cachedPage: {
        notifications: [createNotification(NEWEST_ID)],
        nextCursor: NEWEST_ID,
      },
    })

    await waitForIntersectionReports(
      await screen.findByText("Your notifications can't be loaded right now."),
    )
    expect(requestPage).not.toHaveBeenCalled()
  })
})
