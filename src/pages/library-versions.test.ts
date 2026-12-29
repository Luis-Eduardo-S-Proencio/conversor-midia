import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { LAME_VERSION, LIBDE265_VERSION, LIBRARY_VERSIONS, SOURCES } from './library-versions'

const root = new URL('../../', import.meta.url)
const text = (path: string) => readFileSync(new URL(path, root), 'utf8')

describe('versões das bibliotecas com licença MPL ou LGPL', () => {
  it.each(Object.entries(LIBRARY_VERSIONS))('%s: a versão citada é a instalada', (name, version) => {
    expect((JSON.parse(text(`node_modules/${name}/package.json`)) as { version: string }).version).toBe(version)
  })

  it('o libheif e o libde265 citados são os que estão no WebAssembly', async () => {
    const load = createRequire(import.meta.url)
    const heif = (load('libheif-js/wasm-bundle') as { heif_get_version: () => string })
    expect(heif.heif_get_version()).toBe(LIBRARY_VERSIONS['libheif-js'])
    expect(readFileSync(new URL('node_modules/libheif-js/libheif-wasm/libheif.wasm', root)).includes(LIBDE265_VERSION)).toBe(true)
  })

  it('os textos publicados apontam para os mesmos endereços', () => {
    const lame = text('public/licencas/lame-lgpl.txt')
    expect(lame).toContain(`LAME ${LAME_VERSION}`)
    for (const url of [SOURCES.lame, SOURCES.mp3Encoder]) expect(lame).toContain(url)
    const heif = text('public/licencas/libheif-lgpl.txt')
    for (const url of [SOURCES.libheif, SOURCES.libde265, SOURCES.libheifJs, SOURCES.libheifBuild]) expect(heif).toContain(url)
    expect(text('public/licencas/mediabunny-mpl.txt')).toContain(SOURCES.mediabunny)
  })
})
