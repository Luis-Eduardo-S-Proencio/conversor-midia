import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import { ALL_MODEL_PACKS, type ModelFile, type ModelPack } from '../src/core/models.ts'

/**
 * Os modelos do Transcrever áudio e do Remover fundo ficam fora do repositório (cerca de 380 MB): antes de servir ou
 * montar o site, este plugin garante que `public/modelos/<id>/` tem exatamente os arquivos de cada pacote de
 * `ALL_MODEL_PACKS`, baixando do
 * Hugging Face (revisão fixa) o que faltar e conferindo a impressão digital (SHA-256) de cada um. Arquivo que não
 * confere não entra no site: o build para com o motivo. Pastas de revisões antigas são apagadas.
 */

export const MODELS_DIR = 'modelos'

export const sourceUrl = (pack: ModelPack, file: ModelFile) => `https://huggingface.co/${pack.repo}/resolve/${pack.revision}/${file.path}`

export const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

/** Confere tamanho e impressão digital; devolve o motivo quando não confere. */
export function checkFile(file: ModelFile, bytes: Uint8Array): string | null {
  if (bytes.length !== file.bytes) return `${file.path}: ${bytes.length} bytes, esperado ${file.bytes}`
  const digest = sha256(bytes)
  return digest === file.sha256 ? null : `${file.path}: SHA-256 ${digest}, esperado ${file.sha256}`
}

async function readIfExists(path: string): Promise<Uint8Array | null> {
  try {
    return await readFile(path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

async function download(pack: ModelPack, file: ModelFile, target: string): Promise<void> {
  const response = await fetch(sourceUrl(pack, file))
  if (!response.ok) throw new Error(`Modelo: não foi possível baixar ${pack.id}/${file.path} (${response.status}).`)
  const bytes = new Uint8Array(await response.arrayBuffer())
  const problem = checkFile(file, bytes)
  if (problem) throw new Error(`Modelo: o arquivo baixado não confere (${pack.id}/${problem}).`)
  await mkdir(dirname(target), { recursive: true })
  // Grava ao lado e só então troca: um build interrompido não deixa arquivo pela metade com o nome certo.
  await writeFile(`${target}.part`, bytes)
  await rename(`${target}.part`, target)
}

/** Deixa `<publicDir>/modelos/` só com os pacotes atuais, conferidos. */
export async function ensureModels(publicDir: string, log: (message: string) => void = console.log, packs: readonly ModelPack[] = ALL_MODEL_PACKS): Promise<void> {
  const root = join(publicDir, MODELS_DIR)
  for (const pack of packs) {
    for (const file of pack.files) {
      const target = join(root, pack.id, ...file.path.split('/'))
      const existing = await readIfExists(target)
      if (existing && checkFile(file, existing) === null) continue
      log(`Modelo: baixando ${pack.id}/${file.path} (${(file.bytes / 1e6).toFixed(1)} MB)…`)
      await download(pack, file, target)
    }
  }
  const current = new Set(packs.map((pack) => pack.id))
  const entries = await readdir(root, { withFileTypes: true })
  await Promise.all(entries.filter((entry) => !current.has(entry.name)).map((entry) => rm(join(root, entry.name), { recursive: true, force: true })))
}

/** No começo do servidor de desenvolvimento, dos testes e do build (antes de o Vite copiar `public/`). */
export function siteModels(publicDir: URL): Plugin {
  const dir = fileURLToPath(publicDir)
  return {
    name: 'media-tools:models',
    async buildStart() {
      await ensureModels(dir, (message) => this.info(message))
    },
  }
}
