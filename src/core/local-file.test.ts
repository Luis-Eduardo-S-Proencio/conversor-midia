import { describe, expect, it } from 'vitest'
import { COPY_LIMIT_BYTES, SLOW_FILE, UNREADABLE_FILE, keepFile } from './local-file'

const refusal = () => new DOMException('The requested file could not be read', 'NotReadableError')

/** Um arquivo como o da galeria do Android: entrega só nas leituras da lista. */
function borrowed(answers: Array<'ok' | 'recusa' | 'nunca'>) {
  const file = new File(['foto'], '1000257945.jpg', { type: 'image/jpeg', lastModified: 5 })
  let reads = 0
  file.arrayBuffer = () => {
    const answer = answers[reads] ?? 'recusa'
    reads += 1
    if (answer === 'nunca') return new Promise(() => {})
    return answer === 'ok' ? Promise.resolve(new TextEncoder().encode('foto').buffer) : Promise.reject(refusal())
  }
  return { file, reads: () => reads }
}

describe('keepFile', () => {
  it('lê uma vez só: a cópia continua legível depois que o aparelho recusa o original', async () => {
    const { file, reads } = borrowed(['ok'])
    const kept = await keepFile(file)
    expect(await kept.text()).toBe('foto')
    expect(await kept.text()).toBe('foto')
    expect([kept.name, kept.type, kept.lastModified]).toEqual(['1000257945.jpg', 'image/jpeg', 5])
    expect(reads()).toBe(1)
    await expect(file.arrayBuffer()).rejects.toThrow()
  })

  it('tenta de novo quando a recusa é passageira', async () => {
    const { file, reads } = borrowed(['recusa', 'recusa', 'ok'])
    expect(await (await keepFile(file, { delays: [0, 0] })).text()).toBe('foto')
    expect(reads()).toBe(3)
  })

  it('recusada sempre, diz o motivo real, e não que está corrompida', async () => {
    await expect(keepFile(borrowed([]).file, { delays: [0] })).rejects.toThrow(UNREADABLE_FILE)
    expect(UNREADABLE_FILE).not.toMatch(/corromp/)
  })

  it('a leitura que veio pela metade é refeita', async () => {
    const file = new File(['foto inteira'], 'a.jpg')
    let reads = 0
    file.arrayBuffer = () => Promise.resolve(new TextEncoder().encode((reads += 1) === 1 ? 'foto' : 'foto inteira').buffer)
    expect(await (await keepFile(file, { delays: [0] })).text()).toBe('foto inteira')
  })

  it('a foto da nuvem que chega com tamanho zero é conferida de novo; o vazio de verdade continua vazio', async () => {
    const late = new File([], 'nuvem.jpg')
    let reads = 0
    late.arrayBuffer = () => Promise.resolve(new TextEncoder().encode((reads += 1) === 1 ? '' : 'foto').buffer)
    expect(await (await keepFile(late, { delays: [0] })).text()).toBe('foto')
    const empty = new File([], 'vazio.png')
    expect(await keepFile(empty, { delays: [0] })).toBe(empty)
  })

  it('uma leitura que não anda termina com explicação', async () => {
    await expect(keepFile(borrowed(['nunca']).file, { timeout: 10 })).rejects.toThrow(SLOW_FILE)
  })

  it('cancelar interrompe a espera, e a próxima leitura não fica presa', async () => {
    const controller = new AbortController()
    const stuck = keepFile(borrowed(['nunca']).file, { signal: controller.signal })
    controller.abort()
    await expect(stuck).rejects.toMatchObject({ name: 'AbortError' })
    expect(await (await keepFile(borrowed(['ok']).file)).text()).toBe('foto')
  })

  it('o arquivo grande não é copiado', async () => {
    const file = new File(['x'], 'longo.mp4')
    Object.defineProperty(file, 'size', { value: COPY_LIMIT_BYTES + 1 })
    expect(await keepFile(file)).toBe(file)
  })

  it('muitas de uma vez são lidas aos poucos', async () => {
    let [now, most] = [0, 0]
    const files = Array.from({ length: 6 }, () => {
      const file = new File(['a'], 'a.jpg')
      file.arrayBuffer = async () => {
        most = Math.max(most, (now += 1))
        await new Promise((resolve) => setTimeout(resolve, 2))
        now -= 1
        return new ArrayBuffer(1)
      }
      return file
    })
    await Promise.all(files.map((file) => keepFile(file)))
    expect(most).toBe(2)
  })
})
