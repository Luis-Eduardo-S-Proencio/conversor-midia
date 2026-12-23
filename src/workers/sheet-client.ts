import { createSession, oneShot, type TaskSession } from './rpc-client'
import type { SheetTasks } from './sheet.worker'

const create = () => new Worker(new URL('./sheet.worker.ts', import.meta.url), { type: 'module' })

/** Uma tarefa de planilha num Worker só dela. */
export const runSheet = oneShot<SheetTasks>(create)

/** Um Worker que continua com o arquivo aberto enquanto a pessoa muda as opções. */
export const openSheetSession = (): TaskSession<SheetTasks> => createSession<SheetTasks>(create)
