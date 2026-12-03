import { renderHook } from "@testing-library/react"
import type { ReactNode } from "react"
import { describe, expect, it, onTestFinished, vi } from "vitest"
import { CancelError } from "../errors/errors.shared"
import { HttpClientApiContext, type HttpApiClientWeb } from "../http"
import type { UseRefreshMetadataRequest } from "../integrations/plugins/types"
import { openAppTestDatabase } from "../rxdb/appDatabase.fixture"
import { useRefreshCollectionMetadata } from "./useRefreshCollectionMetadata"

const { getRefreshMetadataPluginData } = vi.hoisted(
  function createPluginDataSpy() {
    return {
      getRefreshMetadataPluginData: vi.fn(async function cancelBeforeTheRequest(
        _request: UseRefreshMetadataRequest,
      ): Promise<never> {
        throw new CancelError()
      }),
    }
  },
)

vi.mock(
  "../integrations/plugins/usePluginRefreshMetadata",
  function mockPluginRefreshMetadata() {
    return {
      usePluginRefreshMetadata: function useMockPluginRefreshMetadata() {
        return getRefreshMetadataPluginData
      },
    }
  },
)

const driveFolder: { linkType: "DRIVE"; linkData: { fileId: string } } = {
  linkType: "DRIVE",
  linkData: { fileId: "dune" },
}

const refreshCollection = async ({
  collectionId,
  DatabaseWrapper,
}: {
  collectionId: string
  DatabaseWrapper: (props: { children: ReactNode }) => ReactNode
}) => {
  // The plugin step cancels the refresh, so it never reaches the HTTP client.
  const httpClientApi = {} as HttpApiClientWeb
  const wrapper = function RefreshWrapper({
    children,
  }: {
    children: ReactNode
  }) {
    return (
      <DatabaseWrapper>
        <HttpClientApiContext.Provider value={httpClientApi}>
          {children}
        </HttpClientApiContext.Provider>
      </DatabaseWrapper>
    )
  }
  const { result, unmount } = renderHook(useRefreshCollectionMetadata, {
    wrapper,
  })
  onTestFinished(unmount)

  getRefreshMetadataPluginData.mockClear()
  result.current.mutate(collectionId)

  await vi.waitFor(function expectThePluginStep() {
    expect(getRefreshMetadataPluginData).toHaveBeenCalledOnce()
  })

  return getRefreshMetadataPluginData.mock.lastCall?.[0]
}

describe("useRefreshCollectionMetadata", () => {
  it("asks for the source credentials of a collection that a library sync covers", async () => {
    const { database, wrapper } = await openAppTestDatabase()
    const librarySync = await database.datasource.post({
      type: "DRIVE",
      tags: [],
      lastSyncedAt: null,
      syncStatus: null,
      createdAt: new Date().toISOString(),
      modifiedAt: null,
    })
    const collection = await database.obokucollection.post({
      ...driveFolder,
      librarySyncIds: [librarySync._id],
      books: [],
      createdAt: new Date().toISOString(),
      modifiedAt: null,
    })

    await expect(
      refreshCollection({
        collectionId: collection._id,
        DatabaseWrapper: wrapper,
      }),
    ).resolves.toEqual(driveFolder)
  })

  it("asks for no source credentials for a collection that no library sync covers", async () => {
    const { database, wrapper } = await openAppTestDatabase()
    const collection = await database.obokucollection.post({
      ...driveFolder,
      books: [],
      createdAt: new Date().toISOString(),
      modifiedAt: null,
    })

    await expect(
      refreshCollection({
        collectionId: collection._id,
        DatabaseWrapper: wrapper,
      }),
    ).resolves.toEqual({ linkType: "file" })
  })
})
