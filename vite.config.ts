import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { siteModels } from './scripts/model-build.ts'
import { notFoundPage } from './scripts/not-found-build.ts'
import { serviceWorker } from './scripts/service-worker-build.ts'

interface VercelHeaderRule {
  source: string
  headers: Array<{ key: string; value: string }>
}

/**
 * Os mesmos cabeçalhos de segurança da Vercel (vercel.json) na prévia local, que é onde os
 * testes E2E rodam: assim a CSP e o isolamento entre origens (COOP e COEP) de produção são
 * testados antes do deploy. O servidor de desenvolvimento (e o Vitest, que herda esta
 * configuração) fica sem eles, porque o recarregamento automático usa scripts embutidos; sem
 * o isolamento, a IA apenas roda com uma linha de execução (`workers/models/engine-threads.ts`).
 */
function productionHeaders(): Record<string, string> {
  const config = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url), 'utf8')) as { headers?: VercelHeaderRule[] }
  const rule = config.headers?.find((entry) => entry.source === '/(.*)')
  return Object.fromEntries((rule?.headers ?? []).map(({ key, value }) => [key, value]))
}

/**
 * Na Vercel, `/assets/` vai como imutável: o navegador usa o que guardou, sem perguntar ao servidor. A prévia marca
 * tudo como `no-cache`, e o navegador pergunta se mudou; a resposta "não mudou" (304) vem sem os cabeçalhos de
 * segurança (na Vercel também), e o WebKit recusa abrir um Worker assim em uma página isolada (COEP; visto no E2E em
 * 17/12/2026). Na prévia, `/assets/` sempre vem inteiro, com os cabeçalhos, como chega ao navegador na Vercel.
 */
function previewFullAssets(): Plugin {
  return {
    name: 'media-tools:preview-full-assets',
    configurePreviewServer(server) {
      server.middlewares.use((request, _response, next) => {
        if (request.url?.startsWith('/assets/')) {
          delete request.headers['if-none-match']
          delete request.headers['if-modified-since']
        }
        next()
      })
    },
  }
}

/** Arquivo da fonte usada logo na primeira tela, só o subconjunto latino. */
const PRELOADED_FONTS = [/inter-latin-wght-normal-[\w-]+\.woff2$/]

/**
 * Preload da fonte no index.html do build: o navegador a baixa junto com o CSS, em vez de só
 * descobrir que precisa dela depois de montar a página (o texto não "pula").
 */
function preloadFonts(): Plugin {
  return {
    name: 'media-tools:preload-fonts',
    apply: 'build',
    transformIndexHtml(_html, context) {
      const files = Object.keys(context.bundle ?? {}).filter((file) => PRELOADED_FONTS.some((pattern) => pattern.test(file)))
      return files.map((file) => ({
        tag: 'link',
        attrs: { rel: 'preload', href: `/${file}`, as: 'font', type: 'font/woff2', crossorigin: '' },
        injectTo: 'head',
      }))
    },
  }
}

/** Versão mostrada no Sobre: a do package.json, num lugar só. */
const APP_VERSION = (JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }).version

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), preloadFonts(), previewFullAssets(), siteModels(new URL('./public/', import.meta.url)), notFoundPage(new URL('./vercel.json', import.meta.url)), serviceWorker(new URL('./src/service-worker/sw.ts', import.meta.url))],
  resolve: {
    // O Transformers.js importa o ONNX Runtime com placa de vídeo (WebGPU), cujo motor tem 27 MB; o Transcrever áudio
    // usa só o processador (WebAssembly), com o motor de 14 MB, que roda em todo navegador suportado.
    // Só o Ampliar com IA usa a placa de vídeo, no computador: pede o motor dela por outro nome, para não cair nesta troca.
    alias: [
      { find: /^onnxruntime-web\/webgpu$/, replacement: 'onnxruntime-web/wasm' },
      { find: /^onnxruntime-web-gpu$/, replacement: fileURLToPath(new URL('./node_modules/onnxruntime-web/dist/ort.webgpu.bundle.min.mjs', import.meta.url)) },
    ],
  },
  define: { __APP_VERSION__: JSON.stringify(APP_VERSION) },
  // Workers como módulos ES: permitem carregar bibliotecas sob demanda dentro deles (ex.: fflate).
  worker: {
    format: 'es',
    // Código de 10 caracteres no nome (o padrão é 8) desde 17/12/2026, quando o site passou a ser isolado entre origens
    // (COOP e COEP): todos os Workers ganharam nome novo. Um nome antigo pode estar no cache do navegador (guardado por
    // um ano) sem o COEP, e o Chrome e o Firefox não abrem esse Worker em uma página isolada. Não voltar para 8.
    rolldownOptions: { output: { entryFileNames: 'assets/[name]-[hash:10].js', chunkFileNames: 'assets/[name]-[hash:10].js' } },
  },
  build: {
    // Fontes e imagens (a onda da troca de tema) sempre como arquivos: embutidas (data:) seriam bloqueadas pela CSP
    // (font-src e img-src 'self').
    assetsInlineLimit: (filePath) => (/\.(woff2|svg)$/.test(filePath) ? false : undefined),
  },
  preview: { headers: productionHeaders() },
})
