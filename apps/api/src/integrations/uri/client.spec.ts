import { ObokuErrorCode } from "@oboku/shared"
import { readSourceErrorCode } from "../plugins/toSourceErrorCode.fixture.js"
import { getFromWebAddress } from "./client.js"

describe("getFromWebAddress", () => {
  it.each([
    ["an address that is not a URL", "books/dune.epub"],
    ["an address that is not http(s)", "ftp://books.example/dune.epub"],
  ])("fails as a server it cannot reach for %s", async (_, url) => {
    await expect(
      readSourceErrorCode("URI", getFromWebAddress({ url })),
    ).resolves.toBe(ObokuErrorCode.ERROR_PROVIDER_CONNECTION_SERVER_UNREACHABLE)
  })
})
