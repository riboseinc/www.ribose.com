// Bounded-concurrency map over a list, preserving result order.
// Worker pool of `limit` async runners pulls from a shared index cursor,
// so slow items never block the pool beyond their own slot.
export const mapWithConcurrency = async <T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> => {
  const results = new Array<R>(items.length)
  let next = 0
  const runners = Array.from(
    { length: Math.max(0, Math.min(limit, items.length)) },
    async () => {
      while (next < items.length) {
        const index = next++
        results[index] = await worker(items[index]!, index)
      }
    },
  )
  await Promise.all(runners)
  return results
}
