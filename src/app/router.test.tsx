import { describe, expect, it } from 'vitest'
import vercelJson from '../../vercel.json?raw'
import { rewritePatterns } from '../../scripts/not-found-patterns'
import { router } from './router'

// O servidor só entrega o app, com status 200, nos endereços listados no vercel.json: o resto é 404.

/** Todos os endereços do roteador, menos o "não encontrada". */
const paths = (router.routes[0]?.children ?? []).flatMap((route) => (route.path && route.path !== '*' ? [`/${route.path}`] : []))
const patterns = rewritePatterns(vercelJson)
const served = (path: string) => patterns.some((pattern) => pattern.test(path))

describe('endereços do vercel.json', () => {
  it('todos os do roteador, com ou sem barra no fim', () => {
    expect(paths.length).toBeGreaterThan(100)
    expect(paths.filter((path) => !served(path) || !served(`${path}/`))).toEqual([])
  })

  it('nenhum a mais: cada endereço listado existe no roteador', () => {
    const { rewrites } = JSON.parse(vercelJson) as { rewrites: Array<{ source: string }> }
    const listed = rewrites.flatMap(({ source }) => {
      const [, base = '', rest = ''] = /^\/\((\w+)(?:\(\?:\/\(\?:([\w|-]+)\)\)\?)?\/\?\)$/.exec(source) ?? []
      expect(base, source).not.toBe('')
      return [`/${base}`, ...rest.split('|').filter(Boolean).map((path) => `/${base}/${path}`)]
    })
    expect(listed.toSorted()).toEqual([...new Set(paths)].toSorted())
  })

  it('o que não existe, ou saiu do site, fica de fora', () => {
    for (const path of ['/nao-existe', '/imagens/nao-existe', '/imagens/converter/x', '/utilitarios/metadados', '/imagens/metadados', '/assets/x.js', '/modelos/x', '/imagensx']) expect(served(path), path).toBe(false)
  })
})
