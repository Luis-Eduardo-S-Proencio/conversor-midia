// Uso: node banco.mjs PORTA rotulo memMB cpu%x100 vezes "12mp:9 50mp:15 ..."  -> uma linha por execução; resumo no fim.
import { spawn } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire('C:/Users/EXCELLENCE/Documents/Programas/conversor-midia/melhorar-imagem/package.json')
const { chromium } = require('@playwright/test')
const S = process.env.PASTA // pasta temporária da sessão, com barras normais; as fotos ficam em PASTA/pesadas
const [porta, rotulo, mem, cpu, vezes, casos] = process.argv.slice(2)
mkdirSync(`${S}/saidas`, { recursive: true })
const LIMITE = Number(process.env.LIMITE ?? 40) * 1000 // por execução: sem isto, com pouca memória o teste esperava para sempre
const med = (v) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]
const ua = 'Mozilla/5.0 (Linux; Android 13; Aparelho) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'
async function rodar(tipo, n, k) {
  // launch, e não launchServer + connect: ligado de longe, o Playwright transfere os arquivos pela conexão e soma uns 0,7 s por foto de 50 MP.
  const browser = await chromium.launch(); const cdp = await browser.newBrowserCDPSession(); const processos = (await cdp.send('SystemInfo.getProcessInfo')).processInfo; const raiz = processos.find((x) => x.type === 'browser').id
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: ua, serviceWorkers: 'block', acceptDownloads: true, locale: 'pt-BR' })
  if (process.env.FRACO) await ctx.route(/\.js(\?|$)/, async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, body: /worker/i.test(r.request().url()) ? "Object.defineProperty(Object.getPrototypeOf(navigator),'deviceMemory',{get:()=>2});" + (await res.text()) : await res.text() }) })
  const p = await ctx.newPage(); let caiu = ''; p.on('crash', () => (caiu = 'página caiu'))
  await p.goto(`http://localhost:${porta}/imagens/colagem`); await p.locator('h1').first().waitFor(); await p.waitForTimeout(700)
  const out = `${S}/vigia-${process.pid}.csv`; if (existsSync(out)) unlinkSync(out)
  const v = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', new URL('./vigia.ps1', import.meta.url).pathname.slice(1), '-Raiz', String(raiz), '-LimiteMB', mem, '-Cpu', cpu, '-Saida', out]); v.stdout.on('data', async (d) => { if (rodar.avisou) return; rodar.avisou = true; const id = Number(/falha (\d+)/.exec(String(d))?.[1]); const agora = (await cdp.send('SystemInfo.getProcessInfo')).processInfo; console.log('vigia:', String(d).trim(), '| fora do grupo:', agora.find((x) => x.id === id)?.type ?? '?', '| no navegador:', agora.map((x) => x.type + ' ' + x.id).join(', ')) })
  const ate = Date.now() + 15000; while (Date.now() < ate && (!existsSync(out) || readFileSync(out, 'utf8').length < 20)) await new Promise((r) => setTimeout(r, 100))
  // Ritmo da tela: maior intervalo entre dois quadros e entre dois giros da fila da página.
  await p.evaluate(() => { window.__q = []; let a = performance.now(); const f = () => { const n = performance.now(); window.__q.push([Date.now(), n - a]); a = n; requestAnimationFrame(f) }; requestAnimationFrame(f); window.__l = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__l.push([performance.timeOrigin + e.startTime, e.duration]) }).observe({ entryTypes: ['longtask'] }) })
  const r = { rotulo, tipo, n }; const erro = () => p.getByRole('alert').filter({ visible: true }).allInnerTexts().catch(() => [])
  const passo = async () => {
    const t0 = Date.now(); await p.locator('input[type=file]').first().setInputFiles(Array.from({ length: n }, (_, i) => `${S}/pesadas/${tipo}-${String(i + 1).padStart(2, '0')}.jpg`))
    await p.waitForFunction((n) => document.querySelectorAll('button[aria-label^="Foto "]').length >= n, n, { timeout: 90000 }); const t1 = Date.now(); await p.waitForTimeout(600)
    const t2 = Date.now(); await p.getByRole('button', { name: /^Criar colagem/ }).filter({ visible: true }).first().click(); const d = p.getByRole('button', { name: /^Baixar/ }).filter({ visible: true }).first()
    await d.or(p.getByRole('alert').filter({ visible: true }).first()).first().waitFor({ timeout: 90000 }); if (!(await d.isVisible())) throw new Error((await erro()).join(' ')); const t3 = Date.now(); await p.waitForTimeout(1500); const t4 = Date.now()
    const q = await p.evaluate(() => [window.__q, window.__l]); const am = readFileSync(out, 'utf8').trim().split('\n').slice(1).map((l) => l.split(',').map(Number)).filter((x) => x.length === 4)
    const entre = (a, b) => am.filter((x) => x[0] >= a && x[0] <= b).map((x) => x[1]); const base = am[0][1]; const gap = (a, b) => Math.round(Math.max(0, ...q[0].filter((x) => x[0] >= a && x[0] <= b).map((x) => x[1]))); const longas = (a, b) => Math.round(q[1].filter((x) => x[0] >= a && x[0] <= b).reduce((s, x) => s + x[1], 0))
    Object.assign(r, { abrir: (t1 - t0) / 1000, criar: (t3 - t2) / 1000, base, picoAbrir: Math.max(...entre(t0, t1)), aberta: med(entre(t2 - 300, t2)), picoCriar: Math.max(...entre(t2, t3)), depois: med(entre(t4 - 400, t4)), quadroAbrir: gap(t0, t1), quadroCriar: gap(t2, t3), longaAbrir: longas(t0, t1), longaCriar: longas(t2, t3) })
    if (k === 0) { const [f] = await Promise.all([p.waitForEvent('download'), d.click()]); await f.saveAs(`${S}/saidas/${rotulo}-${tipo}-${n}.jpg`) }
  }
  try { await Promise.race([passo(), new Promise((_, no) => setTimeout(() => no(new Error('sem resposta em ' + LIMITE / 1000 + ' s')), LIMITE).unref())]) } catch (e) { r.falha = caiu || String(e.message).split('\n')[0].slice(0, 160); const rapido = (x, d) => Promise.race([x.catch(() => d), new Promise((ok) => setTimeout(() => ok(d), 4000))]); r.fotos = await rapido(p.locator('button[aria-label^="Foto "]').count(), -1); r.avisos = (await rapido(erro(), ['tela não responde'])).join(' | ').slice(0, 300); try { const am = readFileSync(out, 'utf8').trim().split('\n').slice(1).map((l) => l.split(',').map(Number)).filter((x) => x.length === 4); r.pico = Math.max(...am.map((x) => x[1])); r.processos = [am[0][3], am.at(-1)[3]] } catch {} }
  await Promise.race([browser.close().catch(() => {}), new Promise((ok) => setTimeout(ok, 4000))]); v.kill(); try { process.kill(raiz) } catch {} // o que este teste abriu
  return r
}
const saida = `${S}/banco-${rotulo}.jsonl`; if (!process.env.JUNTA) writeFileSync(saida, '')
for (const c of casos.split(' ')) { const [tipo, n] = c.split(':'); const todas = []; for (let k = 0; k < Number(vezes); k++) { const r = await rodar(tipo, Number(n), k); appendFileSync(saida, JSON.stringify(r) + '\n'); todas.push(r); if (r.falha) console.log(JSON.stringify(r)) }
  const ok = todas.filter((r) => !r.falha); if (ok.length) { const m = (k) => med(ok.map((r) => r[k])); const faixa = (k) => `${Math.min(...ok.map((r) => r[k]))}-${Math.max(...ok.map((r) => r[k]))}`; console.log(`${rotulo} ${c} (${ok.length}/${todas.length}) abrir ${m('abrir')} s | criar ${m('criar')} s (${faixa('criar')}) | pico abrir +${m('picoAbrir') - m('base')} MB | pico criar +${m('picoCriar') - m('base')} MB (${faixa('picoCriar')}) | parada +${m('aberta') - m('base')} | depois +${m('depois') - m('base')} | maior pausa da tela ${m('quadroAbrir')}/${m('quadroCriar')} ms | tarefas longas ${m('longaAbrir')}/${m('longaCriar')} ms`) } }
