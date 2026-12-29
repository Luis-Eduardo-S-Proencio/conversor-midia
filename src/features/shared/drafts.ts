/**
 * Rascunho de uma edição em andamento, no IndexedDB deste aparelho (28/12/2026, decisão do usuário: o Android fecha a
 * aba que ficou em segundo plano, e a edição se perdia ao voltar). Some ao sair do editor, ao ser descartado ou, se
 * ninguém voltar, depois de `MAX_AGE_MS`. Falha em guardar nunca atrapalha a edição: o rascunho é só uma segurança.
 */
export interface DraftFile {
  id: string
  file: File
}

export interface Draft<S> {
  key: string
  tool: string
  savedAt: number
  files: readonly DraftFile[]
  state: S
}

/** `edit`: o que muda a cada toque; `files`: os arquivos, pesados, gravados só quando a lista muda. */
interface Row {
  key: string
  tool: string
  savedAt: number
  files?: readonly DraftFile[]
  state?: unknown
}

const DB_NAME = 'media-tools-rascunhos'
const STORES = ['files', 'states'] as const
type StoreName = (typeof STORES)[number]

/** Um rascunho esquecido some sozinho depois de 3 dias. */
export const MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000

const TAB_KEY = 'media-tools:rascunho'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      for (const name of STORES) request.result.createObjectStore(name, { keyPath: 'key' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB'))
    request.onblocked = () => reject(new Error('IndexedDB ocupado'))
  })
}

async function transact(mode: IDBTransactionMode, work: (store: (name: StoreName) => IDBObjectStore) => void): Promise<void> {
  const db = await openDb()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORES, mode)
      transaction.oncomplete = () => resolve()
      transaction.onerror = transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB'))
      work((name) => transaction.objectStore(name))
    })
  } finally {
    db.close()
  }
}

/** Sem espaço, sem permissão ou navegação privada: a edição segue sem rascunho. */
function quietly(work: Promise<unknown>): Promise<void> {
  return work.then(
    () => {},
    (error: unknown) => {
      if (import.meta.env.DEV) console.warn('Rascunho:', error)
    },
  )
}

export const saveDraftFiles = (key: string, tool: string, files: readonly DraftFile[]): Promise<void> => quietly(transact('readwrite', (store) => store('files').put({ key, tool, savedAt: Date.now(), files } satisfies Row)))

export const saveDraftState = (key: string, tool: string, state: unknown): Promise<void> => quietly(transact('readwrite', (store) => store('states').put({ key, tool, savedAt: Date.now(), state } satisfies Row)))

export const dropDraft = (key: string): Promise<void> =>
  quietly(
    transact('readwrite', (store) => {
      for (const name of STORES) store(name).delete(key)
    }),
  )

async function readRows(): Promise<{ files: Row[]; states: Row[] }> {
  const rows = { files: [] as Row[], states: [] as Row[] }
  await transact('readonly', (store) => {
    for (const name of STORES) {
      const request = store(name).getAll()
      request.onsuccess = () => {
        rows[name] = request.result as Row[]
      }
    }
  })
  return rows
}

const lockName = (key: string) => `media-tools:rascunho:${key}`

/** Os rascunhos cujo editor está aberto em alguma aba: não são de ninguém mais. */
async function inUse(): Promise<ReadonlySet<string>> {
  if (!navigator.locks) return new Set()
  const { held = [] } = await navigator.locks.query()
  return new Set(held.map((lock) => lock.name ?? ''))
}

/** Marca o rascunho como aberto nesta aba, até a função devolvida. Fechada a aba, a marca some sozinha. */
export function holdDraft(key: string): () => void {
  if (!navigator.locks) return () => {}
  const controller = new AbortController()
  let release = () => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  navigator.locks.request(lockName(key), { signal: controller.signal }, () => held).catch(() => {})
  return () => {
    release()
    controller.abort()
  }
}

/** O rascunho mais novo de uma ferramenta, com os arquivos. Os vencidos, de qualquer ferramenta, saem nesta hora. */
export async function findDraft<S>(tool: string): Promise<Draft<S> | null> {
  try {
    const [rows, busy] = await Promise.all([readRows(), inUse()])
    const oldest = Date.now() - MAX_AGE_MS
    const free = (row: Row) => !busy.has(lockName(row.key))
    const savedAt = (key: string) => Math.max(0, ...[...rows.files, ...rows.states].filter((row) => row.key === key).map((row) => row.savedAt))
    const stale = new Set([...rows.files, ...rows.states].filter((row) => free(row) && savedAt(row.key) < oldest).map(({ key }) => key))
    for (const key of stale) void dropDraft(key)
    const found = rows.states
      .filter((row) => row.tool === tool && free(row) && !stale.has(row.key))
      .toSorted((a, b) => b.savedAt - a.savedAt)
      .flatMap((row) => {
        const files = rows.files.find(({ key }) => key === row.key)?.files
        return files?.length ? [{ key: row.key, tool, savedAt: row.savedAt, files, state: row.state as S }] : []
      })
    return found[0] ?? null
  } catch (error) {
    if (import.meta.env.DEV) console.warn('Rascunho:', error)
    return null
  }
}

/** O banco só existe para quem já teve um rascunho: perguntar por ele não pode criá-lo. */
async function hasDrafts(): Promise<boolean> {
  if (typeof indexedDB === 'undefined' || !indexedDB.databases) return false
  return (await indexedDB.databases()).some(({ name }) => name === DB_NAME)
}

/** Ao abrir o site: apaga os rascunhos vencidos. */
export async function dropStaleDrafts(): Promise<void> {
  if (await hasDrafts().catch(() => false)) await findDraft('')
}

/**
 * Apaga todos os rascunhos, a pedido (botão do Sobre), e diz quantos ficaram: os de um editor aberto em outra aba, que
 * os gravaria de novo. Ao contrário do resto daqui, a falha chega a quem chamou: a pessoa precisa saber que não apagou.
 */
export async function clearDrafts(): Promise<{ kept: number }> {
  if (!(await hasDrafts())) return { kept: 0 }
  const [rows, busy] = await Promise.all([readRows(), inUse()])
  const keys = [...new Set([...rows.files, ...rows.states].map(({ key }) => key))]
  const free = keys.filter((key) => !busy.has(lockName(key)))
  await transact('readwrite', (store) => {
    for (const name of STORES) for (const key of free) store(name).delete(key)
  })
  const tab = readTabDraft()
  if (tab && free.includes(tab.key)) writeTabDraft(null)
  return { kept: keys.length - free.length }
}

/*
 * A aba lembra o próprio rascunho (o `sessionStorage` sobrevive quando o Android descarta a aba e ela é recarregada):
 * o dela volta sozinho; o de outra aba, só se a pessoa pedir. `restoring`: voltando agora. Se a aba cair no meio (foto
 * pesada demais para a memória), a próxima abertura pergunta em vez de tentar sozinha e cair de novo.
 */
export interface TabDraft {
  key: string
  restoring: boolean
}

export function readTabDraft(): TabDraft | null {
  try {
    const [key, step] = (sessionStorage.getItem(TAB_KEY) ?? '').split(' ')
    return key ? { key, restoring: step === 'voltando' } : null
  } catch {
    return null
  }
}

export function writeTabDraft(tab: TabDraft | null): void {
  try {
    if (tab) sessionStorage.setItem(TAB_KEY, tab.restoring ? `${tab.key} voltando` : tab.key)
    else sessionStorage.removeItem(TAB_KEY)
  } catch {
    // Sem armazenamento da aba: o rascunho é oferecido, e não aberto sozinho.
  }
}
