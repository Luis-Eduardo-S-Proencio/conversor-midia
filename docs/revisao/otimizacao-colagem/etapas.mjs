// Cronometra cada etapa de abrir e de criar, no site de verdade: embrulha as chamadas do navegador na página e nos Workers.
// Uso: PASTA=... node etapas.mjs PORTA "12mp:9 50mp:15"
import { createRequire } from 'node:module'
const require = createRequire('C:/Users/EXCELLENCE/Documents/Programas/conversor-midia/melhorar-imagem/package.json')
const { chromium } = require('@playwright/test')
const S = process.env.PASTA
const [porta, casos] = process.argv.slice(2)
const EMBRULHO = (lado) => `;(() => {
  const canal = new BroadcastChannel('etapas'), agora = () => performance.timeOrigin + performance.now()
  const diz = (nome, a, extra) => canal.postMessage({ lado: '${lado}', nome, a, ms: agora() - a, extra })
  const px = (o) => (o && o.width ? o.width + 'x' + o.height : o && o.size !== undefined ? 'arquivo' : '')
  const assinc = (dono, nome, rotulo, extra) => { if (!dono || !dono[nome]) return; const f = dono[nome]; dono[nome] = async function (...x) { const a = agora(), e = extra ? extra.call(this, ...x) : ''; try { return await f.apply(this, x) } finally { diz(rotulo, a, e) } } }
  const sinc = (dono, nome, rotulo, extra) => { if (!dono || !dono[nome]) return; const f = dono[nome]; dono[nome] = function (...x) { const a = agora(), e = extra ? extra.call(this, ...x) : ''; try { return f.apply(this, x) } finally { diz(rotulo, a, e) } } }
  assinc(Blob.prototype, 'arrayBuffer', 'ler arquivo', function () { return Math.round(this.size / 1024) + ' KB' })
  assinc(self, 'createImageBitmap', 'createImageBitmap', (s, ...r) => px(s) + (r.length > 3 ? ' corte' : ''))
  if (self.OffscreenCanvas) assinc(OffscreenCanvas.prototype, 'convertToBlob', 'gravar', function (o) { return px(this) + ' ' + ((o && o.type) || '') })
  const C = self.OffscreenCanvasRenderingContext2D; if (C) { sinc(C.prototype, 'drawImage', 'drawImage', function (s) { return px(s) + ' em ' + px(this.canvas) }); sinc(C.prototype, 'getImageData', 'getImageData', function () { return px(this.canvas) }) }
  if (self.ImageDecoder) assinc(ImageDecoder.prototype, 'decode', 'ImageDecoder', () => '')
  if ('${lado}' === 'worker') { self.addEventListener('message', (e) => { if (e.data && e.data.kind) diz('pedido ' + e.data.kind, agora(), '') }); const p = self.postMessage; self.postMessage = function (...x) { diz('resposta', agora(), ''); return p.apply(self, x) } }
})();
`
const b = await chromium.launch()
for (const c of casos.split(' ')) {
  const [tipo, n] = c.split(':')
  const ctx = await b.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: 'block', acceptDownloads: true, locale: 'pt-BR' })
  await ctx.route(/worker[^/]*\.js(\?|$)/i, async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, body: EMBRULHO('worker') + (await res.text()) }) })
  const p = await ctx.newPage()
  await p.addInitScript({ content: EMBRULHO('página') + `;window.__e=[];new BroadcastChannel('etapas').onmessage=(m)=>window.__e.push(m.data);` })
  await p.goto(`http://localhost:${porta}/imagens/colagem`); await p.locator('h1').first().waitFor(); await p.waitForTimeout(800)
  const fase = async (nome, faz) => {
    await p.evaluate(() => { window.__e.length = 0 }); const t = Date.now(); await faz(); const total = Date.now() - t; await p.waitForTimeout(400)
    const e = await p.evaluate(() => window.__e); const g = new Map()
    for (const x of e) { const k = `${x.lado} | ${x.nome} | ${x.extra}`; const v = g.get(k) ?? { vezes: 0, ms: 0 }; v.vezes++; v.ms += x.ms; g.set(k, v) }
    console.log(`\n## ${tipo} x${n}: ${nome}, total ${total} ms; o primeiro evento veio ${Math.round(Math.min(...e.map((x) => x.a)) - t)} ms depois do pedido`)
    for (const [k, v] of [...g].sort((x, y) => y[1].ms - x[1].ms).slice(0, 14)) console.log(`${String(Math.round(v.ms)).padStart(6)} ms  ${String(v.vezes).padStart(3)}x  média ${(v.ms / v.vezes).toFixed(0).padStart(4)}  ${k}`)
    const w = e.filter((x) => x.lado === 'worker' && /^(pedido|resposta)/.test(x.nome)).sort((x, y) => x.a - y.a); let ocupado = 0, ini = 0
    for (const x of w) { if (x.nome.startsWith('pedido')) ini = x.a; else if (ini) { ocupado += x.a - ini; ini = 0 } }
    console.log(`Worker ocupado: ${Math.round(ocupado)} ms de ${total}`)
  }
  await fase('abrir', async () => {
    await p.locator('input[type=file]').first().setInputFiles(Array.from({ length: +n }, (_, i) => `${S}/pesadas/${tipo}-${String(i + 1).padStart(2, '0')}.jpg`))
    await p.waitForFunction((n) => document.querySelectorAll('button[aria-label^="Foto "]').length >= n, +n, { timeout: 90000 })
  })
  await fase('criar', async () => {
    await p.getByRole('button', { name: /^Criar colagem/ }).filter({ visible: true }).first().click()
    await p.getByRole('button', { name: /^Baixar/ }).filter({ visible: true }).first().waitFor({ timeout: 90000 })
  })
  await ctx.close()
}
await b.close()
