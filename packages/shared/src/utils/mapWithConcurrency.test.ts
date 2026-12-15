import { describe, expect, it, vi } from "vitest"
import { mapWithConcurrency } from "./mapWithConcurrency"

const wait = (delay: number) =>
  new Promise(function resolveAfterDelay(resolve) {
    setTimeout(resolve, delay)
  })

describe("mapWithConcurrency", () => {
  it("gives the results in the order of the items, whatever order the calls end in", async () => {
    const delays = [30, 10, 20]

    const results = await mapWithConcurrency(
      delays,
      async function waitThenDouble(delay) {
        await wait(delay)

        return delay * 2
      },
      2,
    )

    expect(results).toEqual([60, 20, 40])
  })

  it("runs at most `concurrency` calls at the same time", async () => {
    const runningCounts = vi.fn<(count: number) => void>()
    let running = 0

    await mapWithConcurrency(
      [1, 2, 3, 4, 5],
      async function countRunningCalls() {
        running += 1
        runningCounts(running)
        await wait(5)
        running -= 1
      },
      2,
    )

    expect(Math.max(...runningCounts.mock.calls.map(([count]) => count))).toBe(
      2,
    )
  })

  it("gives no results for no items", async () => {
    await expect(
      mapWithConcurrency([], async (item) => item, 2),
    ).resolves.toEqual([])
  })
})
