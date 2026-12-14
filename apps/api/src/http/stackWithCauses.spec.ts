import { toStackWithCauses } from "./stackWithCauses.js"

describe("toStackWithCauses", () => {
  it("gives the stack of the error, then the stack of each cause", () => {
    const sourceFailure = new Error("Invalid response: 401")
    const failure = new Error("Sync failed", { cause: sourceFailure })

    expect(toStackWithCauses(failure)).toBe(
      `${failure.stack}\nCaused by: ${sourceFailure.stack}`,
    )
  })

  it("gives a thrown value that is not an error as its string", () => {
    const failure = new Error("Sync failed", { cause: "aborted" })

    expect(toStackWithCauses("timed out")).toBe("timed out")
    expect(toStackWithCauses(failure)).toBe(
      `${failure.stack}\nCaused by: aborted`,
    )
  })

  it("gives no field of a thrown object", () => {
    const thrown = { url: "https://nas.example/dav?passwd=dav-password" }

    expect(toStackWithCauses(thrown)).toBe("[object Object]")
    expect(toStackWithCauses(Object.create(null))).toBe("[object Object]")
  })
})
