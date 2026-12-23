import { createBookDefaults } from "@oboku/shared"
import { renderHook } from "@testing-library/react"
import type { ReactNode } from "react"
import { useNetworkState } from "react-use"
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest"
import { useIsAuthenticated } from "../../auth/useIsAuthenticated"
import { buildConfig, useConfig } from "../../config/useConfig"
import { HttpClientApiContext, type HttpApiClientWeb } from "../../http"
import { useActiveProfile } from "../../profiles/active/useActiveProfile"
import { openAppTestDatabase } from "../appDatabase.fixture"
import { awaitDocumentsPushed } from "./awaitDocumentsPushed"
import { createCouchDb } from "./couchDb.fixture"
import { useBackgroundReplication } from "./useBackgroundReplication"

vi.mock("react-use", { spy: true })
vi.mock("../../auth/useIsAuthenticated", { spy: true })
vi.mock("../../config/useConfig", { spy: true })
vi.mock("../../profiles/active/useActiveProfile", { spy: true })

const setOnline = (online: boolean) => {
  // test double: the hook only reads whether the device is online
  vi.mocked(useNetworkState).mockReturnValue({ online } as ReturnType<
    typeof useNetworkState
  >)
}

const answerConfig = ({ isGoogleEnabled }: { isGoogleEnabled: boolean }) => {
  // test double: the hook only reads the data of the query
  vi.mocked(useConfig).mockReturnValue({
    data: buildConfig({
      FEATURE_SERVER_SYNC_ENABLED: true,
      MICROSOFT_APPLICATION_AUTHORITY: "",
      SHOW_DISABLED_PLUGINS: false,
      ...(isGoogleEnabled && { GOOGLE_API_KEY: "key" }),
    }),
  } as ReturnType<typeof useConfig>)
}

const signIn = () => {
  vi.mocked(useIsAuthenticated).mockReturnValue(true)
  // test double: the hook only reads the name of the profile's database
  vi.mocked(useActiveProfile).mockReturnValue({
    data: { dbName: "userdb-test" },
  } as ReturnType<typeof useActiveProfile>)
}

describe("useBackgroundReplication", () => {
  beforeEach(() => {
    signIn()
    setOnline(true)
    answerConfig({ isGoogleEnabled: false })
  })

  it("pushes an edit made offline when the config changed before the device came back online", async () => {
    const couchDb = createCouchDb()
    const { database, wrapper: DatabaseWrapper } = await openAppTestDatabase()
    const book = await database.book.post(createBookDefaults())
    // test double: the replication only calls `fetch`
    const httpClientApi = {
      fetch: (input, config = {}) => couchDb.fetchCouch({ input, config }),
    } as HttpApiClientWeb
    const { rerender, unmount } = renderHook(useBackgroundReplication, {
      wrapper: function Providers({ children }: { children: ReactNode }) {
        return (
          <DatabaseWrapper>
            <HttpClientApiContext.Provider value={httpClientApi}>
              {children}
            </HttpClientApiContext.Provider>
          </DatabaseWrapper>
        )
      },
    })
    onTestFinished(unmount)
    await awaitDocumentsPushed([book])

    setOnline(false)
    rerender()
    await book.incrementalPatch({ tags: ["fantasy"] })
    answerConfig({ isGoogleEnabled: true })
    rerender()
    setOnline(true)
    rerender()

    await expect.poll(() => couchDb.getDoc(book._id).tags).toEqual(["fantasy"])
  })
})
