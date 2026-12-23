import { describe, expect, it } from 'vitest'
import { injectManifest, precacheManifest, type PrecacheFile } from './service-worker-build.ts'

const build: PrecacheFile[] = [
  { path: 'index.html', content: '<!doctype html>' },
  { path: '404.html', content: '<!doctype html>' },
  { path: 'assets/index-abc123.js', content: 'console.log(1)' },
  { path: 'icons/icon-192.png', content: new Uint8Array([1, 2, 3]) },
  { path: 'sw.js', content: 'service worker' },
  { path: 'assets/index-abc123.js.map', content: '{}' },
  { path: '.vite/manifest.json', content: '{}' },
]

describe('precacheManifest', () => {
  it('guarda os arquivos do build, com o index.html no endereço "/" e sem o próprio service worker', () => {
    expect(precacheManifest(build, 'código').urls).toEqual(['/', '/assets/index-abc123.js', '/icons/icon-192.png'])
  })

  it('os motores pesados e as fontes deles ficam para a primeira vez que alguém os usa', () => {
    const heavy = ['avif_enc-a1.wasm', 'tesseract-core-a1.wasm', 'libheif-a1.wasm', 'por.traineddata-a1.gz', 'qpdf-a1.wasm', 'office.worker-a1.js', 'pdf.worker-a1.js', 'ocr.worker-a1.js', 'media-tools.worker-a1.js', 'transcribe.worker-a1.js', 'transformers.web-a1.js', 'ort-wasm-simd-threaded-a1.wasm', 'ort.wasm.bundle.min-a1.js', 'ort-wasm-simd-threaded.asyncify-a1.wasm', 'ort.webgpu.bundle.min-a1.js', 'FoxitSerif-a1.pfb', 'arimo-latin-400-normal-a1.woff']
    const light = ['image.worker-a1.js', 'video.worker-a1.js', 'document.worker-a1.js', 'util.worker-a1.js', 'pdf-tools-a1.js']
    const { urls, onDemand } = precacheManifest([...heavy, ...light].map((name) => ({ path: `assets/${name}`, content: name })), '')
    expect(urls).toEqual(light.map((name) => `/assets/${name}`).toSorted())
    // A lista deles vai junto: uma versão nova mantém os que a pessoa já usou.
    expect(onDemand).toEqual(heavy.map((name) => `/assets/${name}`).toSorted())
  })

  it('um pedaço que só os motores pesados usam também fica para o primeiro uso (o gerador de MP3 do Worker de áudio)', () => {
    // Cada Worker leva a própria cópia do gerador de MP3 (462 KB): a do Worker de vídeo, que entra na instalação,
    // continua; a do Worker de áudio, que é de uso raro, só vem com ele.
    const files: PrecacheFile[] = [
      { path: 'index.html', content: '<script type="module" src="/assets/index-a1.js"></script>' },
      { path: 'assets/index-a1.js', content: 'new Worker(new URL("/assets/video.worker-a1.js", import.meta.url))' },
      { path: 'assets/video.worker-a1.js', content: 'import("./mediabunny-mp3-encoder-v1.js"); import("./shared-a1.js")' },
      { path: 'assets/mediabunny-mp3-encoder-v1.js', content: 'lame' },
      { path: 'assets/media-tools.worker-a1.js', content: 'import("./mediabunny-mp3-encoder-m1.js"); import("./shared-a1.js")' },
      { path: 'assets/mediabunny-mp3-encoder-m1.js', content: new TextEncoder().encode('import("./lame-m1.js")') },
      { path: 'assets/lame-m1.js', content: 'só do gerador de MP3 do Worker de áudio' },
      { path: 'assets/shared-a1.js', content: 'usado pelos dois Workers' },
      { path: 'assets/orphan-a1.js', content: 'ninguém cita' },
    ]
    const { urls, onDemand } = precacheManifest(files, '')
    expect(urls).toEqual(['/', '/assets/index-a1.js', '/assets/mediabunny-mp3-encoder-v1.js', '/assets/orphan-a1.js', '/assets/shared-a1.js', '/assets/video.worker-a1.js'])
    expect(onDemand).toEqual(['/assets/lame-m1.js', '/assets/media-tools.worker-a1.js', '/assets/mediabunny-mp3-encoder-m1.js'])
  })

  it('o modelo do Transcrever áudio nunca entra: só é baixado quando a pessoa confirma', () => {
    const files = ['modelos/whisper-base-a1/config.json', 'modelos/whisper-base-a1/onnx/encoder_model_quantized.onnx', 'licencas/lame-lgpl.txt'].map((path) => ({ path, content: path }))
    expect(precacheManifest(files, '').urls).toEqual(['/licencas/lame-lgpl.txt'])
  })

  it('a versão não depende da ordem em que os arquivos foram listados', () => {
    expect(precacheManifest([...build].reverse(), 'código').version).toBe(precacheManifest(build, 'código').version)
  })

  it('a versão muda quando um arquivo guardado muda, e não quando muda o que fica fora do cache', () => {
    const { version } = precacheManifest(build, 'código')
    const changedIndex = build.map((file) => (file.path === 'index.html' ? { ...file, content: '<!doctype html><p>' } : file))
    const changedMap = build.map((file) => (file.path.endsWith('.map') ? { ...file, content: '{"x":1}' } : file))
    expect(precacheManifest(changedIndex, 'código').version).not.toBe(version)
    expect(precacheManifest(changedMap, 'código').version).toBe(version)
  })

  it('a versão muda quando o código do service worker muda', () => {
    expect(precacheManifest(build, 'outro código').version).not.toBe(precacheManifest(build, 'código').version)
  })
})

describe('injectManifest', () => {
  it('troca o marcador pela lista e pela versão', () => {
    const manifest = { version: 'v1', urls: ['/', '/a.js'], onDemand: ['/assets/qpdf-a1.wasm'] }
    expect(injectManifest('const MANIFEST = __SW_MANIFEST__;', manifest)).toBe(
      'const MANIFEST = {"version":"v1","urls":["/","/a.js"],"onDemand":["/assets/qpdf-a1.wasm"]};',
    )
  })

  it('recusa código sem o marcador ou com mais de um', () => {
    const manifest = { version: 'v1', urls: [], onDemand: [] }
    expect(() => injectManifest('const MANIFEST = {};', manifest)).toThrow()
    expect(() => injectManifest('__SW_MANIFEST__ __SW_MANIFEST__', manifest)).toThrow()
  })
})
