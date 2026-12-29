import { describe, expect, it } from 'vitest'
import { createTurns, pause } from './turns'

describe('createTurns', () => {
  it('respeita o limite e a ordem de chegada', async () => {
    const inTurn = createTurns(2)
    const order: number[] = []
    let [now, most] = [0, 0]
    await Promise.all(
      Array.from({ length: 7 }, (_, index) =>
        inTurn(async () => {
          order.push(index)
          most = Math.max(most, (now += 1))
          await pause(2)
          now -= 1
        }),
      ),
    )
    expect(most).toBe(2)
    expect(order).toEqual([0, 1, 2, 3, 4, 5, 6])
  })

  it('o que falha libera a vaga', async () => {
    const inTurn = createTurns(1)
    const failed = inTurn(() => Promise.reject(new Error('falhou')))
    const next = inTurn(() => Promise.resolve('ok'))
    await expect(failed).rejects.toThrow('falhou')
    await expect(next).resolves.toBe('ok')
  })
})
