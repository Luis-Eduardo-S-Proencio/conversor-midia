// O mesmo pedido de colagem no Worker do build de antes e no de agora, com os casos difíceis; diferença ponto a ponto.
// Uso: PASTA=... node comparar.mjs PORTA_ANTES PORTA_DEPOIS [chromium|firefox]
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
const R = 'C:/Users/EXCELLENCE/Documents/Programas/conversor-midia/melhorar-imagem'
const pw = createRequire(R + '/package.json')('@playwright/test'); const S = process.env.PASTA
const [pa, pd, nome = 'chromium'] = process.argv.slice(2); const FORA = `${S}/comparar-${nome}`; mkdirSync(FORA, { recursive: true })
const le = (f) => readFileSync(f).toString('base64'); const A = (f) => `${S}/amostras/${f}`, F = (f) => `${R}/tests/fixtures/images/${f}`
const casos = [
  ['12mp', [`${S}/pesadas/12mp-02.jpg`, `${S}/pesadas/12mp-04.jpg`]], ['50mp', [`${S}/pesadas/50mp-02.jpg`, `${S}/pesadas/50mp-03.jpg`]],
  ['50mp zoom 4', [`${S}/pesadas/50mp-02.jpg`, `${S}/pesadas/50mp-03.jpg`], { zoom: 4 }], ['50mp livre com giro', [`${S}/pesadas/50mp-02.jpg`, `${S}/pesadas/50mp-05.jpg`], { livre: true }],
  ['girada pelo EXIF', [A('girada-gps.jpg'), A('foto-pe.jpg')]], ['girada pelo EXIF, livre', [A('girada-gps.jpg'), A('foto-pe.jpg')], { livre: true }],
  ['progressiva e progressiva 50mp', [A('progressiva.jpg'), A('progressiva-50mp.jpg')]], ['cinza e CMYK', [A('cinza.jpg'), A('cmyk.jpg')]], ['Display P3', ['P3', 'P3']],
  ['PNG e WEBP', [A('foto.png'), A('foto-webp.webp')]], ['PNG transparente', [A('logo.png'), A('print.png')]], ['HEIC e TIFF', [F('quadrantes.heic'), F('quadrantes.tif')]], ['JPG cortado', [A('cortada.jpg'), A('foto-2mp.jpg')]],
]
const naPagina = async ({ worker, files, op }) => {
  const abre = async (b) => { try { const m = await createImageBitmap(b); const d = { width: m.width, height: m.height }; m.close(); return d } catch { return { width: 64, height: 64 } } }
  const blobs = await Promise.all(files.map(async (f) => { if (f !== 'P3') return (await fetch('data:application/octet-stream;base64,' + f)).blob(); const c = new OffscreenCanvas(4000, 3000), x = c.getContext('2d', { colorSpace: 'display-p3' }), g = x.createLinearGradient(0, 0, 4000, 3000); g.addColorStop(0, 'color(display-p3 1 0.1 0.1)'); g.addColorStop(0.5, 'color(display-p3 0.1 0.9 0.2)'); g.addColorStop(1, 'color(display-p3 0.2 0.1 1)'); x.fillStyle = g; x.fillRect(0, 0, 4000, 3000); x.fillStyle = '#fff'; x.font = 'bold 900px Arial'; x.fillText('P3', 1300, 1800); return c.convertToBlob({ type: 'image/jpeg', quality: 0.95 }) }))
  const pieces = []; const [L, H] = [2048, 1536]
  for (const [i, file] of blobs.entries()) { const p = await abre(file), z = op.zoom ?? 1
    if (op.livre) { const w = 900, h = (w * p.height) / p.width; pieces.push({ file, box: { cx: i ? 1420 : 620, cy: 760, width: w, height: h, rotation: i ? 14 : -11 }, radius: 24, border: 20, borderColor: '#ffffff', source: { x: 0, y: 0, ...p }, photo: p }) }
    else { const cw = L / 2 - 36, ch = H - 48, k = Math.min(p.width / cw, p.height / ch) / z, w = cw * k, h = ch * k; pieces.push({ file, box: { cx: i ? L * 0.75 - 6 : L * 0.25 + 6, cy: H / 2, width: cw, height: ch, rotation: 0 }, radius: 24, border: 0, borderColor: '#ffffff', source: { x: (p.width - w) * 0.37, y: (p.height - h) * 0.61, width: w, height: h }, photo: p }) } }
  const w = new Worker(worker, { type: 'module' }); const t = performance.now()
  const r = await new Promise((ok) => { w.onmessage = (e) => ok(e.data); w.onerror = (e) => ok({ ok: false, code: 'worker ' + e.message }); w.postMessage({ id: 1, kind: 'collage', width: L, height: H, background: '#e8e0d0', quality: 0.95, ...(op.livre && { shadow: { blur: 30, offsetY: 10, color: 'rgba(0, 0, 0, 0.35)' } }), pieces }) }); w.terminate()
  if (!r.ok) return { erro: r.code }; const u = new Uint8Array(await r.output.blob.arrayBuffer()); let s = ''; for (let k = 0; k < u.length; k += 32768) s += String.fromCharCode(...u.subarray(k, k + 32768)); return { ms: Math.round(performance.now() - t), jpg: btoa(s) }
}
const dif = async ([a, b]) => { const px = async (j) => { const m = await createImageBitmap(await (await fetch('data:image/jpeg;base64,' + j)).blob()); const c = new OffscreenCanvas(m.width, m.height), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(m, 0, 0); return x.getImageData(0, 0, m.width, m.height) }
  const [p, q] = [await px(a), await px(b)], W = p.width, H = p.height
  const psnr = (dx, dy) => { let s = 0, n = 0; for (let y = 8; y < H - 8; y += 1) for (let x = 8; x < W - 8; x += 1) { const i = (y * W + x) * 4, j = ((y + dy) * W + x + dx) * 4; for (let c = 0; c < 3; c++) { const d = p.data[i + c] - q.data[j + c]; s += d * d } n += 3 } return 10 * Math.log10(65025 / (s / n || 1e-9)) }
  const v = []; for (const dy of [-1, 0, 1]) for (const dx of [-1, 0, 1]) v.push([psnr(dx, dy), dx, dy]); const m = [...v].sort((x, y) => y[0] - x[0])[0]
  let pior = 0; for (let y = 0; y + 8 <= H; y += 8) for (let x = 0; x + 8 <= W; x += 8) for (let c = 0; c < 3; c++) { let s = 0; for (let k = 0; k < 64; k++) { const i = ((y + (k >> 3)) * W + x + (k & 7)) * 4 + c; s += q.data[i] - p.data[i] } pior = Math.max(pior, Math.abs(s / 64)) }
  return `${psnr(0, 0).toFixed(1)} dB; melhor encaixe em ${m[1]},${m[2]}; maior diferença média num bloco de 8x8: ${pior.toFixed(1)} de 255` }
const b = await pw[nome].launch(); const ctx = await b.newContext({ serviceWorkers: 'block', bypassCSP: true })
const lado = async (porta, dist) => { const p = await ctx.newPage(); await p.goto(`http://localhost:${porta}/imagens/colagem`); return [p, '/assets/' + readdirSync(`${S}/${dist}/assets`).find((f) => /^image\.worker.*\.js$/.test(f))] }
const [[a, wa], [d, wd]] = [await lado(pa, 'dist-antes'), await lado(pd, 'dist-depois')]; console.log('#', nome, b.version())
for (const [n, fs, op = {}] of casos) { const files = fs.map((f) => (f === 'P3' ? f : le(f))); const x = await a.evaluate(naPagina, { worker: wa, files, op }), y = await d.evaluate(naPagina, { worker: wd, files, op })
  if (x.erro || y.erro) { console.log(`${n}: antes ${x.erro ?? 'criou'}; agora ${y.erro ?? 'criou'}`); continue }
  const slug = n.replace(/[^a-z0-9]+/gi, '-'); writeFileSync(`${FORA}/${slug}-antes.jpg`, Buffer.from(x.jpg, 'base64')); writeFileSync(`${FORA}/${slug}-depois.jpg`, Buffer.from(y.jpg, 'base64')); console.log(`${n}: ${await d.evaluate(dif, [x.jpg, y.jpg])} (${x.ms} -> ${y.ms} ms)`) }
await b.close()
