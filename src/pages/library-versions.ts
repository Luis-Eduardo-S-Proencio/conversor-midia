/**
 * As versões citadas em "Código-fonte e troca de bibliotecas" (Licenças de código aberto). A MPL e a LGPL pedem o
 * caminho do código-fonte da versão exata: ao atualizar um destes pacotes, `library-versions.test.ts` acusa, e os links
 * daqui e os do começo de `public/licencas/lame-lgpl.txt`, `libheif-lgpl.txt` e `mediabunny-mpl.txt` mudam juntos.
 */
export const LIBRARY_VERSIONS = {
  mediabunny: '1.65.2',
  '@mediabunny/mp3-encoder': '1.65.2',
  'libheif-js': '1.23.5',
} as const

/** Os que não são pacotes: estão dentro do WebAssembly dos de cima. O libheif tem a mesma versão do libheif-js. */
export const LAME_VERSION = '3.100'
export const LIBDE265_VERSION = '1.0.15'

const mediabunny = LIBRARY_VERSIONS.mediabunny
const libheif = LIBRARY_VERSIONS['libheif-js']

export const SOURCES = {
  mediabunny: `https://github.com/Vanilagy/mediabunny/tree/v${mediabunny}`,
  mp3Encoder: `https://github.com/Vanilagy/mediabunny/tree/v${mediabunny}/packages/mp3-encoder`,
  lame: `https://sourceforge.net/projects/lame/files/lame/${LAME_VERSION}/`,
  libheif: `https://github.com/strukturag/libheif/releases/tag/v${libheif}`,
  libde265: `https://github.com/strukturag/libde265/releases/tag/v${LIBDE265_VERSION}`,
  libheifJs: `https://github.com/catdad-experiments/libheif-js/tree/${libheif}`,
  libheifBuild: 'https://github.com/catdad-experiments/libheif-emscripten',
  moldak: 'https://github.com/Luis-Eduardo-S-Proencio/conversor-midia',
} as const
