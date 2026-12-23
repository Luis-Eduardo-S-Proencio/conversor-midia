import { existsSync, readFileSync, statSync } from 'node:fs'
import { copyFile, readFile } from 'node:fs/promises'
import { join, resolve, sep } from 'node:path'
import type { Plugin } from 'vite'
import { rewritePatterns } from './not-found-patterns.ts'

/** A Vercel entrega este arquivo, com o status 404, quando o endereço não é um arquivo nem está nos rewrites. */
export const NOT_FOUND_FILE = '404.html'

/**
 * Página inexistente com status 404, e não 200. O `404.html` é o próprio app (cópia do index.html), que mostra a página
 * não encontrada; um endereço de verdade esquecido no `vercel.json` ainda abriria certo, só com o status errado
 * (`src/app/router.test.tsx` confere a lista). A prévia local responde como a Vercel, para os testes E2E.
 */
export function notFoundPage(vercelJson: URL): Plugin {
  let outDir = ''
  return {
    name: 'media-tools:not-found',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    writeBundle: {
      order: 'post',
      sequential: true,
      handler: () => copyFile(join(outDir, 'index.html'), join(outDir, NOT_FOUND_FILE)),
    },
    configurePreviewServer(server) {
      const patterns = rewritePatterns(readFileSync(vercelJson, 'utf8'))
      const isFile = (path: string) => {
        const file = resolve(outDir, `.${path}`)
        return file.startsWith(outDir + sep) && existsSync(file) && statSync(file).isFile()
      }
      server.middlewares.use((request, response, next) => {
        const path = decodeURI(new URL(request.url ?? '/', 'http://localhost').pathname)
        if (path === '/' || patterns.some((pattern) => pattern.test(path)) || isFile(path)) return next()
        readFile(join(outDir, NOT_FOUND_FILE)).then((page) => {
          response.writeHead(404, { ...server.config.preview.headers, 'Content-Type': 'text/html; charset=utf-8' })
          response.end(page)
        }, next)
      })
    },
  }
}
