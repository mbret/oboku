import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"

vi.mock("../secrets/useUnlockMasterKey", function mockMasterKey() {
  return {
    useUnlockMasterKey: function useUnlockMasterKey() {
      return { masterKey: "master-key", unlockMasterKey: vi.fn() }
    },
    useUnlockedMasterKey: function useUnlockedMasterKey() {
      return { data: "master-key" }
    },
  }
})

const SECRETS: Record<string, string> = {
  "koofr-secret": "koofr-app-password",
  "nas-secret": "nas-password",
}

vi.mock("../secrets/useDecryptedSecret", function mockDecryptedSecret() {
  return {
    useDecryptedSecret: function useDecryptedSecret({ id }: { id?: string }) {
      return { data: id ? SECRETS[id] : undefined }
    },
  }
})

import { TestConnection, type TestConnectionFn } from "./TestConnection"
import { activateLocale } from "../i18n/activateLocale"

const KOOFR_CONNECTION = {
  url: "https://app.koofr.net/dav/Koofr",
  username: "reader@example.com",
  passwordAsSecretId: "koofr-secret",
}

const NAS_CONNECTION = {
  url: "https://nas.example.com/dav",
  username: "reader",
  passwordAsSecretId: "nas-secret",
}

describe("TestConnection", () => {
  beforeAll(function activateEnglish() {
    return activateLocale("en")
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it("tests once on mount, then once more when the address stops changing", async () => {
    const testConnection = vi.fn<TestConnectionFn>(async function connect() {
      return true
    })
    const renderWithUrl = (url: string) => (
      <I18nProvider i18n={i18n}>
        <QueryClientProvider client={queryClient}>
          <TestConnection
            connectionData={{ ...KOOFR_CONNECTION, url }}
            connectorType="webdav"
            testConnection={testConnection}
          />
        </QueryClientProvider>
      </I18nProvider>
    )
    const queryClient = new QueryClient()
    const { rerender } = render(renderWithUrl(`${KOOFR_CONNECTION.url}/B`))

    for (const folder of ["Bo", "Boo", "Books"]) {
      rerender(renderWithUrl(`${KOOFR_CONNECTION.url}/${folder}`))
    }

    await expect.poll(() => testConnection.mock.calls).toHaveLength(2)
    expect(testConnection.mock.lastCall?.[0].url).toBe(
      `${KOOFR_CONNECTION.url}/Books`,
    )
  })

  it("tests a connector's password only against that connector's URL", async () => {
    const testConnection = vi.fn<TestConnectionFn>(async function connect() {
      return true
    })
    const queryClient = new QueryClient()
    const renderConnection = (connectionData: typeof KOOFR_CONNECTION) => (
      <I18nProvider i18n={i18n}>
        <QueryClientProvider client={queryClient}>
          <TestConnection
            connectionData={connectionData}
            connectorType="webdav"
            testConnection={testConnection}
          />
        </QueryClientProvider>
      </I18nProvider>
    )
    const { rerender } = render(renderConnection(KOOFR_CONNECTION))

    rerender(renderConnection(NAS_CONNECTION))

    const passwordsByUrl: Record<string, string> = {
      [KOOFR_CONNECTION.url]: "koofr-app-password",
      [NAS_CONNECTION.url]: "nas-password",
    }
    await expect
      .poll(() => testConnection.mock.lastCall?.[0].url)
      .toBe(NAS_CONNECTION.url)
    for (const [{ url, password }] of testConnection.mock.calls) {
      expect(password).toBe(passwordsByUrl[url])
    }
  })

  it("tests only an address that starts with http:// or https://", async () => {
    const testConnection = vi.fn<TestConnectionFn>(async function connect() {
      return true
    })

    render(
      <I18nProvider i18n={i18n}>
        <QueryClientProvider client={new QueryClient()}>
          <TestConnection
            connectionData={{ ...NAS_CONNECTION, url: "192.168.1.10/dav" }}
            connectorType="webdav"
            testConnection={testConnection}
          />
          <TestConnection
            connectionData={{
              ...NAS_CONNECTION,
              url: "http://192.168.1.10/dav",
            }}
            connectorType="webdav"
            testConnection={testConnection}
          />
        </QueryClientProvider>
      </I18nProvider>,
    )

    await expect
      .poll(() => testConnection.mock.calls.map(([{ url }]) => url))
      .toEqual(["http://192.168.1.10/dav"])
  })

  it("tests a connector whose type stores no URL", async () => {
    const testConnection = vi.fn<TestConnectionFn>(async function connect() {
      return true
    })

    render(
      <I18nProvider i18n={i18n}>
        <QueryClientProvider client={new QueryClient()}>
          <TestConnection
            connectionData={{
              url: "",
              username: "reader@example.com",
              passwordAsSecretId: "koofr-secret",
            }}
            connectorType="koofr"
            testConnection={testConnection}
          />
        </QueryClientProvider>
      </I18nProvider>,
    )

    await expect
      .poll(() => testConnection.mock.lastCall?.[0])
      .toMatchObject({
        username: "reader@example.com",
        password: "koofr-app-password",
      })
  })
})
