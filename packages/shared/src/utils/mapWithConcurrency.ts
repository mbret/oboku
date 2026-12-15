/**
 * The results of `mapper` for `items`, in the order of `items`. At most
 * `concurrency` calls of `mapper` run at the same time.
 */
export const mapWithConcurrency = async <TInput, TOutput>(
  items: readonly TInput[],
  mapper: (item: TInput) => Promise<TOutput>,
  concurrency: number,
) => {
  const results: TOutput[] = []
  const entries = items.entries()

  const mapRemainingEntries = async () => {
    for (const [index, item] of entries) {
      results[index] = await mapper(item)
    }
  }

  const workerCount = Math.min(concurrency, items.length)

  await Promise.all(Array.from({ length: workerCount }, mapRemainingEntries))

  return results
}
