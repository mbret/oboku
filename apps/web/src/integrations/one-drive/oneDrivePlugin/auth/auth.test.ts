import { InteractionRequiredAuthError } from "@azure/msal-browser"
import { isMicrosoftConsumerAccount } from "@oboku/shared"
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { activateLocale } from "../../../../i18n/activateLocale"
import { CancelError } from "../../../../errors/errors.shared"
import { ONE_DRIVE_GRAPH_SCOPES } from "../constants"

const { publicClientApplication } = vi.hoisted(function createMsalMocks() {
  return { publicClientApplication: vi.fn() }
})

vi.mock("@azure/msal-browser", function mockMsalBrowser() {
  return {
    BrowserAuthErrorCodes: {
      interactionInProgress: "interaction_in_progress",
      interactionInProgressCancelled: "interaction_in_progress_cancelled",
      popupWindowError: "popup_window_error",
      userCancelled: "user_cancelled",
    },
    BrowserCacheLocation: {
      LocalStorage: "localStorage",
    },
    EventType: {
      ACQUIRE_TOKEN_SUCCESS: "msal:acquireTokenSuccess",
      ACTIVE_ACCOUNT_CHANGED: "msal:activeAccountChanged",
      LOGIN_SUCCESS: "msal:loginSuccess",
      LOGOUT_SUCCESS: "msal:logoutSuccess",
    },
    InteractionRequiredAuthError: class InteractionRequiredAuthError extends Error {},
    PublicClientApplication: publicClientApplication,
  }
})

import {
  clearOneDriveSession,
  initializeOneDriveSession,
  requestMicrosoftAccessToken,
  requestOneDriveSourceCredentials,
} from "./auth"

const CLIENT_ID = "reader-client-id"
const AUTHORITY = "https://login.microsoftonline.com/common"

function createOneDriveAuthTestContext({
  initialAccount,
}: {
  initialAccount: {
    homeAccountId: string
    name: string
    tenantId: string
    username: string
  } | null
}) {
  const account = initialAccount ?? {
    homeAccountId: "reader.contoso-tenant-id",
    name: "Reader",
    tenantId: "contoso-tenant-id",
    username: "reader@example.com",
  }

  let activeAccount = initialAccount

  const client = {
    acquireTokenPopup: vi.fn(),
    acquireTokenSilent: vi.fn(),
    addEventCallback: vi.fn(),
    clearCache: vi.fn(async () => undefined),
    getActiveAccount: vi.fn(() => activeAccount),
    getAllAccounts: vi.fn(() => (activeAccount ? [activeAccount] : [])),
    handleRedirectPromise: vi.fn(async () => null),
    initialize: vi.fn(async () => undefined),
    loginPopup: vi.fn(),
    setActiveAccount: vi.fn((nextAccount) => {
      activeAccount = nextAccount
    }),
  }

  publicClientApplication.mockImplementation(
    function PublicClientApplication() {
      return client
    },
  )

  return {
    account,
    client,
  }
}

function initializeConfiguredSession() {
  return initializeOneDriveSession({
    clientId: CLIENT_ID,
    authority: AUTHORITY,
  })
}

beforeAll(function activateEnglish() {
  return activateLocale("en")
})

describe("OneDrive auth", () => {
  beforeEach(async function startWithoutOneDriveSession() {
    await clearOneDriveSession()
    publicClientApplication.mockReset()
  })

  it("forwards the authority override to token requests", async () => {
    const { account, client } = createOneDriveAuthTestContext({
      initialAccount: {
        homeAccountId: "reader.contoso-tenant-id",
        name: "Reader",
        tenantId: "contoso-tenant-id",
        username: "reader@example.com",
      },
    })

    client.acquireTokenSilent.mockResolvedValueOnce({
      accessToken: "consumer-token",
      account,
      expiresOn: new Date("2026-04-10T10:15:00.000Z"),
    })

    await initializeConfiguredSession()

    await requestMicrosoftAccessToken({
      authority: "https://login.microsoftonline.com/consumers",
      scopes: ["OneDrive.ReadOnly"],
    })

    expect(client.acquireTokenSilent).toHaveBeenCalledWith(
      expect.objectContaining({
        authority: "https://login.microsoftonline.com/consumers",
        scopes: ["OneDrive.ReadOnly"],
      }),
    )
  })

  it("supports interactive-only token requests without reselecting the account", async () => {
    const { account, client } = createOneDriveAuthTestContext({
      initialAccount: {
        homeAccountId: "reader.contoso-tenant-id",
        name: "Reader",
        tenantId: "contoso-tenant-id",
        username: "reader@example.com",
      },
    })

    client.acquireTokenPopup.mockResolvedValueOnce({
      accessToken: "interactive-token",
      account,
      expiresOn: new Date("2026-04-10T10:15:00.000Z"),
    })

    await initializeConfiguredSession()

    await expect(
      requestMicrosoftAccessToken({
        interaction: "interactive-only",
        scopes: ["Files.Read"],
      }),
    ).resolves.toEqual(
      expect.objectContaining({
        accessToken: "interactive-token",
      }),
    )

    expect(client.acquireTokenSilent).not.toHaveBeenCalled()
    expect(client.acquireTokenPopup).toHaveBeenCalledWith(
      expect.objectContaining({
        account,
        authority: undefined,
        scopes: ["Files.Read"],
      }),
    )
    expect(client.loginPopup).not.toHaveBeenCalled()
  })

  it("maps graph auth into OneDrive provider credentials", async () => {
    const { account, client } = createOneDriveAuthTestContext({
      initialAccount: {
        homeAccountId: "reader.contoso-tenant-id",
        name: "Reader",
        tenantId: "contoso-tenant-id",
        username: "reader@example.com",
      },
    })

    const expiresOn = new Date(Date.now() + 10 * 60 * 1000)

    client.acquireTokenSilent.mockResolvedValueOnce({
      accessToken: "graph-token",
      account,
      expiresOn,
    })

    await initializeConfiguredSession()

    await expect(requestOneDriveSourceCredentials()).resolves.toEqual({
      accessToken: "graph-token",
      expiresAt: expiresOn.getTime(),
    })

    expect(client.acquireTokenSilent).toHaveBeenCalledWith(
      expect.objectContaining({
        scopes: ONE_DRIVE_GRAPH_SCOPES,
      }),
    )
  })

  it("forces a silent refresh when the cached token has less than five minutes left", async () => {
    const { account, client } = createOneDriveAuthTestContext({
      initialAccount: {
        homeAccountId: "reader.contoso-tenant-id",
        name: "Reader",
        tenantId: "contoso-tenant-id",
        username: "reader@example.com",
      },
    })

    client.acquireTokenSilent
      .mockResolvedValueOnce({
        accessToken: "stale-token",
        account,
        expiresOn: new Date(Date.now() + 2 * 60 * 1000),
      })
      .mockResolvedValueOnce({
        accessToken: "fresh-token",
        account,
        expiresOn: new Date(Date.now() + 10 * 60 * 1000),
      })

    await initializeConfiguredSession()

    await expect(
      requestMicrosoftAccessToken({
        minimumValidityMs: 5 * 60 * 1000,
        scopes: ["Files.Read"],
      }),
    ).resolves.toEqual(
      expect.objectContaining({
        accessToken: "fresh-token",
      }),
    )

    expect(client.acquireTokenSilent).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        forceRefresh: false,
        scopes: ["Files.Read"],
      }),
    )
    expect(client.acquireTokenSilent).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        forceRefresh: true,
        scopes: ["Files.Read"],
      }),
    )
  })

  it("keeps popup window failures as real errors", async () => {
    const { client } = createOneDriveAuthTestContext({
      initialAccount: null,
    })

    client.loginPopup.mockRejectedValueOnce({
      errorCode: "popup_window_error",
    })

    await initializeConfiguredSession()

    await expect(
      requestMicrosoftAccessToken({
        interaction: "interactive-only",
        scopes: ["Files.Read"],
      }),
    ).rejects.toEqual(
      expect.objectContaining({
        errorCode: "popup_window_error",
      }),
    )
  })

  it("still maps user-cancelled popups to CancelError", async () => {
    const { client } = createOneDriveAuthTestContext({
      initialAccount: null,
    })

    client.loginPopup.mockRejectedValueOnce({
      errorCode: "user_cancelled",
    })

    await initializeConfiguredSession()

    await expect(
      requestMicrosoftAccessToken({
        interaction: "interactive-only",
        scopes: ["Files.Read"],
      }),
    ).rejects.toBeInstanceOf(CancelError)
  })

  it("returns CancelError for silent-only requests when interaction is required", async () => {
    const { client } = createOneDriveAuthTestContext({
      initialAccount: null,
    })

    client.acquireTokenSilent.mockRejectedValueOnce(
      new InteractionRequiredAuthError(
        "interaction_required",
        "test-correlation-id",
      ),
    )

    await initializeConfiguredSession()

    await expect(
      requestMicrosoftAccessToken({
        interaction: "silent-only",
        scopes: ["Files.Read"],
      }),
    ).rejects.toBeInstanceOf(CancelError)

    expect(client.loginPopup).not.toHaveBeenCalled()
    expect(client.acquireTokenPopup).not.toHaveBeenCalled()
  })

  it("detects Microsoft consumer accounts from tenant metadata", async () => {
    expect(
      isMicrosoftConsumerAccount({
        homeAccountId: "reader.9188040d-6c67-4c5b-b112-36a304b66dad",
        tenantId: "9188040d-6c67-4c5b-b112-36a304b66dad",
      }),
    ).toBe(true)

    expect(
      isMicrosoftConsumerAccount({
        homeAccountId: "reader.contoso-tenant-id",
        tenantId: "contoso-tenant-id",
      }),
    ).toBe(false)
  })

  it("does not initialize a session when OneDrive is not configured", async () => {
    createOneDriveAuthTestContext({
      initialAccount: null,
    })

    await expect(
      initializeOneDriveSession({ clientId: "", authority: AUTHORITY }),
    ).resolves.toBeUndefined()

    expect(publicClientApplication).not.toHaveBeenCalled()
  })

  it("rejects with an error when multiple cached accounts exist and none is active", async () => {
    const ctx = createOneDriveAuthTestContext({
      initialAccount: null,
    })

    await initializeConfiguredSession()

    ctx.client.getAllAccounts.mockReturnValue([
      {
        homeAccountId: "alice.tenant-a",
        name: "Alice",
        tenantId: "tenant-a",
        username: "alice@example.com",
      },
      {
        homeAccountId: "bob.tenant-b",
        name: "Bob",
        tenantId: "tenant-b",
        username: "bob@example.com",
      },
    ])

    await expect(
      requestMicrosoftAccessToken({
        scopes: ["Files.Read"],
      }),
    ).rejects.toThrow(
      "Multiple Microsoft accounts were found. Please clear the OneDrive session from the OneDrive integration page and sign in again.",
    )

    expect(ctx.client.acquireTokenSilent).not.toHaveBeenCalled()
    expect(ctx.client.loginPopup).not.toHaveBeenCalled()
  })

  it("reuses the client it creates when the session is configured", async () => {
    const { account, client } = createOneDriveAuthTestContext({
      initialAccount: {
        homeAccountId: "reader.contoso-tenant-id",
        name: "Reader",
        tenantId: "contoso-tenant-id",
        username: "reader@example.com",
      },
    })

    await initializeConfiguredSession()

    client.acquireTokenSilent.mockResolvedValueOnce({
      accessToken: "graph-token",
      account,
      expiresOn: new Date("2026-04-10T10:15:00.000Z"),
    })

    await expect(
      requestMicrosoftAccessToken({
        scopes: ["Files.Read"],
      }),
    ).resolves.toEqual(
      expect.objectContaining({
        accessToken: "graph-token",
      }),
    )

    expect(publicClientApplication).toHaveBeenCalledTimes(1)
  })
})
