/** Falha prevista, com a mensagem pronta para a pessoa (em português e sem detalhe técnico). */
export class UserError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UserError'
  }
}

export const isAbort = (error: unknown): boolean => error instanceof DOMException && error.name === 'AbortError'

export const abortError = () => new DOMException('Tarefa cancelada.', 'AbortError')

const MEMORY = 'Este aparelho não tem memória suficiente para este arquivo. Tente em um computador ou com um arquivo menor.'
const UNEXPECTED = 'Algo deu errado ao processar. O arquivo pode estar corrompido ou usar um recurso que ainda não é suportado.'

/** Mensagem para a pessoa a partir de qualquer erro; o detalhe técnico fica fora da tela. */
export function userMessage(error: unknown): string {
  if (error instanceof UserError) return error.message
  if (error instanceof Error) {
    const failedAllocation = (error instanceof RangeError || error.name === 'InternalError') && /alloc|memory|array length|buffer length/i.test(error.message)
    if (failedAllocation || /out of memory/i.test(error.message)) return MEMORY
    if (error.name === 'NotReadableError' || error.name === 'NotFoundError') return 'Não foi possível ler o arquivo. Ele pode ter sido movido ou apagado.'
  }
  return UNEXPECTED
}
