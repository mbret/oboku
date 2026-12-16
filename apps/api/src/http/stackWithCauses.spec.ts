import { toStackWithCauses } from "./stackWithCauses.js"

const ACCESS_SECRET = "access-secret-value"

const createNanoError = (statusCode: number, reason: string) =>
  Object.assign(new Error(reason), {
    scope: "couch",
    statusCode,
    request: {
      method: "get",
      url: "http://admin:couch-password@couchdb:5984/userdb-72656164/library-sync-1?revs=true",
      headers: { "x-access-secret": ACCESS_SECRET },
    },
  })

describe("toStackWithCauses", () => {
  it("starts the stack of a CouchDB error from nano with its request", () => {
    const couchDbFailure = createNanoError(404, "missing")
    const failure = new Error("Library sync failed", { cause: couchDbFailure })

    expect(toStackWithCauses(failure)).toBe(
      `${failure.stack}\nCaused by: CouchDB answered 404 to GET /userdb-72656164/library-sync-1\n${couchDbFailure.stack}`,
    )
  })

  it("adds no request line to another error with a request", () => {
    const failure = Object.assign(new Error("Request failed"), {
      statusCode: 401,
      request: { method: "get", url: "/relative/path" },
    })

    expect(toStackWithCauses(failure)).toBe(failure.stack)
  })

  it("prints none of the request's credentials", () => {
    const stack = toStackWithCauses(createNanoError(409, "conflict"))

    expect(stack).not.toContain(ACCESS_SECRET)
    expect(stack).not.toContain("couch-password")
  })

  it("prints no query of a URL", () => {
    const fetchFailure = new Error(
      "request to https://user:dav-password@nas.example/dav/books?token=dav-token&a=1#top failed, reason: connect ECONNREFUSED",
    )
    const failure = new Error("WebDAV sync failed", { cause: fetchFailure })

    expect(toStackWithCauses(failure)).toContain(
      "Caused by: Error: request to https://nas.example/dav/books?…#top failed, reason: connect ECONNREFUSED",
    )
  })
})
