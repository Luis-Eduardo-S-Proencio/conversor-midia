import { existsSync } from 'node:fs'
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SPEAKER_SEGMENTATION, SPEECH_DETECTOR, WHISPER_BASE } from '../src/core/audio/speech-models.ts'
import { ALL_MODEL_PACKS } from '../src/core/models.ts'
import { MODELS_DIR, checkFile, ensureModels, sha256, sourceUrl } from './model-build.ts'

const PUBLIC = join(import.meta.dirname, '..', 'public')
const packDir = (id: string) => join(PUBLIC, MODELS_DIR, id)
/** O servidor dos testes já passou pelo plugin: os modelos estão em `public/modelos/`, conferidos. */
const downloaded = ALL_MODEL_PACKS.every((pack) => existsSync(packDir(pack.id)))

describe('modelos no build', () => {
  it('baixa sempre a mesma revisão do repositório de origem', () => {
    const file = WHISPER_BASE.files.find((item) => item.path === 'config.json')
    if (!file) throw new Error('sem config.json')
    expect(sourceUrl(WHISPER_BASE, file)).toBe(`https://huggingface.co/onnx-community/whisper-base/resolve/${WHISPER_BASE.revision}/config.json`)
    for (const pack of ALL_MODEL_PACKS) {
      expect(pack.revision).toMatch(/^[0-9a-f]{40}$/)
      // A pasta muda com a revisão: arquivos de versões diferentes nunca se misturam no cache do aparelho.
      expect(pack.id).toContain(pack.revision.slice(0, 8))
    }
    const ids = ALL_MODEL_PACKS.map((pack) => pack.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('cada arquivo tem caminho único, tamanho e impressão digital', () => {
    for (const pack of ALL_MODEL_PACKS) {
      const paths = pack.files.map((file) => file.path)
      expect(new Set(paths).size).toBe(paths.length)
      for (const file of pack.files) {
        expect(file.bytes).toBeGreaterThan(0)
        expect(file.sha256).toMatch(/^[0-9a-f]{64}$/)
      }
    }
  })

  it('recusa arquivo de outro tamanho ou com outro conteúdo', () => {
    const bytes = new TextEncoder().encode('{"a":1}')
    const file = { path: 'config.json', bytes: bytes.length, sha256: sha256(bytes) }
    expect(checkFile(file, bytes)).toBeNull()
    expect(checkFile(file, bytes.slice(1))).toContain('bytes')
    expect(checkFile(file, new TextEncoder().encode('{"a":2}'))).toContain('SHA-256')
  })

  it.skipIf(!downloaded)('os arquivos em public/modelos conferem', async () => {
    for (const pack of ALL_MODEL_PACKS) {
      for (const file of pack.files) expect(checkFile(file, await readFile(join(packDir(pack.id), ...file.path.split('/'))))).toBeNull()
    }
  })

  it.skipIf(!downloaded)('com tudo conferido, não baixa nada e apaga as pastas que não estão na lista', async () => {
    // Só os pacotes pequenos: o comportamento é o mesmo, sem copiar centenas de MB.
    const packs = [SPEECH_DETECTOR, SPEAKER_SEGMENTATION]
    const publicDir = await mkdtemp(join(tmpdir(), 'modelos-'))
    try {
      for (const pack of packs) await cp(packDir(pack.id), join(publicDir, MODELS_DIR, pack.id), { recursive: true })
      await mkdir(join(publicDir, MODELS_DIR, 'whisper-base-antigo'), { recursive: true })
      await writeFile(join(publicDir, MODELS_DIR, 'whisper-base-antigo', 'config.json'), '{}')
      const log: string[] = []
      await ensureModels(publicDir, (message) => log.push(message), packs)
      expect(log).toEqual([])
      expect((await readdir(join(publicDir, MODELS_DIR))).sort()).toEqual(packs.map((pack) => pack.id).sort())
    } finally {
      await rm(publicDir, { recursive: true, force: true })
    }
  })
})
