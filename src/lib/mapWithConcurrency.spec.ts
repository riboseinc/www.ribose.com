import { describe, expect, it } from 'vitest'
import { mapWithConcurrency } from './mapWithConcurrency'

describe('mapWithConcurrency', () => {
  it('maps every item and preserves result order', async () => {
    const out = await mapWithConcurrency([1, 2, 3, 4, 5], 2, async (n) => n * 10)
    expect(out).toEqual([10, 20, 30, 40, 50])
  })

  it('never runs more than the concurrency limit at once', async () => {
    let running = 0
    let peak = 0
    await mapWithConcurrency(
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      3,
      async () => {
        running += 1
        peak = Math.max(peak, running)
        await new Promise((r) => setTimeout(r, 5))
        running -= 1
      },
    )
    expect(peak).toBe(3)
  })

  it('handles an empty list', async () => {
    const out = await mapWithConcurrency([], 4, async (n: number) => n)
    expect(out).toEqual([])
  })

  it('propagates worker rejections', async () => {
    await expect(
      mapWithConcurrency([1, 2], 2, async (n) => {
        if (n === 2) throw new Error('boom')
        return n
      }),
    ).rejects.toThrow('boom')
  })
})
