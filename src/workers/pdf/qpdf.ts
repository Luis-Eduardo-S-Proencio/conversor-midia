/** qpdf (WebAssembly): senha, permissões, reparo e recompressão. Baixado só quando uma tarefa o usa. */
import type { QpdfInstance } from '@neslinesli93/qpdf-wasm'
import wasmUrl from '@neslinesli93/qpdf-wasm/dist/qpdf.wasm?url'

interface Files {
  writeFile: (path: string, data: Uint8Array) => void
  readFile: (path: string) => Uint8Array
  unlink: (path: string) => void
}

interface Options {
  locateFile: () => string
  noInitialRun: boolean
}

/** Os tipos do pacote só descrevem `locateFile`; `noInitialRun` é a opção comum do Emscripten. */
type Create = (options: Options) => Promise<QpdfInstance>

export interface QpdfResult {
  /** 0: certo; 3: certo, com avisos; 2: erro. */
  code: number
  output: Uint8Array<ArrayBuffer> | null
  messages: string[]
}

const INPUT = '/entrada.pdf'
const OUTPUT = '/saida.pdf'

/**
 * Roda o qpdf com os argumentos entre o arquivo de entrada e o de saída. Uma instância por execução: a memória
 * do WebAssembly não encolhe, e assim ela sai inteira no fim.
 */
export async function runQpdf(input: Uint8Array, args: readonly string[]): Promise<QpdfResult> {
  const { default: createModule } = await import('@neslinesli93/qpdf-wasm')
  const messages: string[] = []
  const log = (text: string) => messages.push(text)
  // Esta compilação escreve direto no console (ignora `printErr`): as mensagens são recolhidas aqui, para virar
  // explicação, e não vão para o console da pessoa.
  const { error: consoleError, log: consoleLog } = console
  console.error = console.log = (text: unknown) => log(String(text))
  try {
    return await run(createModule as unknown as Create, input, args, messages)
  } finally {
    console.error = consoleError
    console.log = consoleLog
  }
}

async function run(create: Create, input: Uint8Array, args: readonly string[], messages: string[]): Promise<QpdfResult> {
  const qpdf = await create({ locateFile: () => wasmUrl, noInitialRun: true })
  const files = qpdf.FS as unknown as Files
  files.writeFile(INPUT, input)
  let code: number
  try {
    code = qpdf.callMain([INPUT, ...args, OUTPUT])
  } catch (error) {
    if (import.meta.env.DEV) console.error(error)
    code = 2
  }
  let output: Uint8Array<ArrayBuffer> | null = null
  if (code === 0 || code === 3) {
    try {
      output = new Uint8Array(files.readFile(OUTPUT))
    } catch {
      code = 2 // terminou sem gravar nada
    }
  }
  return { code, output, messages }
}

export const isPasswordError = (result: QpdfResult) => result.messages.some((message) => /invalid password/i.test(message))
