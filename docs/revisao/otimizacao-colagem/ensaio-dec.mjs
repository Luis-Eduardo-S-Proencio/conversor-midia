// Compara os jeitos de abrir uma foto de 50 MP, dentro de um Worker, e a diferença de imagem no espaço final.
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire('C:/Users/EXCELLENCE/Documents/Programas/conversor-midia/melhorar-imagem/package.json')
const { chromium, firefox } = require('@playwright/test'); const S = process.env.PASTA // pasta temporária da sessão, com barras normais; as fotos ficam em PASTA/pesadas
const W = `
const get = async (f) => (await fetch(f)).blob()
async function red(b, w, h, e) { const d = new ImageDecoder({ data: await b.arrayBuffer(), type: 'image/jpeg', preferAnimation: false, desiredWidth: Math.ceil(w*e/8), desiredHeight: Math.ceil(h*e/8) }); const { image, complete } = await d.decode(); const info = [image.displayWidth, image.displayHeight, image.format, JSON.stringify(image.colorSpace)].join(); const m = await createImageBitmap(image); image.close(); d.close(); return [m, info, complete] }
function tile(m, W0, crop, tw, th, copia) { const k = m.width / W0; const c = new OffscreenCanvas(tw, th), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(m, crop[0]*k, crop[1]*k, crop[2]*k, crop[3]*k, 0, 0, tw, th); return x.getImageData(0,0,tw,th).data }
const dif = (a, b) => { let s = 0, mx = 0, v = [0,0,0]; for (let i = 0; i < a.length; i += 4) for (let c = 0; c < 3; c++) { const d = b[i+c]-a[i+c]; s += d*d; v[c] += d; if (Math.abs(d) > mx) mx = Math.abs(d) } const n = a.length/4; return { psnr: +(10*Math.log10(65025/(s/(n*3) || 1e-9))).toFixed(1), max: mx, desvioCor: v.map(q => +(q/n).toFixed(2)) } }
onmessage = async (e) => { const out = []; try {
  if (typeof ImageDecoder === 'undefined') { postMessage(['sem ImageDecoder']); return }
  for (const [f, W0, H0, tw, th] of e.data) { const b = await get(f); let t = performance.now(); const full = await createImageBitmap(b); const tf = performance.now() - t; out.push(f + ' inteira ' + full.width + 'x' + full.height + ' ' + tf.toFixed(0) + ' ms')
    const cw = Math.min(W0, H0*tw/th), ch = cw*th/tw, crop = [(W0-cw)/2, (H0-ch)/2, cw, ch].map(Math.round); const ref = tile(full, full.width, crop, tw, th); full.close(); const min = Math.ceil(8*tw/cw)
    for (let q = min; q <= Math.min(7, min + 3); q++) { t = performance.now(); const [m, info, ok] = await red(b, W0, H0, q); const dt = performance.now() - t; out.push('  ' + q + '/8 ' + info + ' ' + dt.toFixed(0) + ' ms ' + JSON.stringify(dif(ref, tile(m, W0, crop, tw, th))) + ' margem ' + (cw*m.width/W0/tw).toFixed(2)); m.close() }
    t = performance.now(); const ms = await Promise.all([0,1,2].map(() => red(b, W0, H0, min))); out.push('  3 juntas ' + (performance.now() - t).toFixed(0) + ' ms'); ms.forEach((x) => x[0].close()) } } catch (x) { out.push('ERRO ' + x) }
  for (const f of ['amostras/cortada.jpg']) { const b = await get(f); for (const [n, g] of [['inteira', () => createImageBitmap(b)], ['reduzida', () => red(b, 2000, 1500, 2)]]) try { const r = await g(); out.push(f + ' ' + n + ' ABRIU ' + (Array.isArray(r) ? r.slice(1) : r.width)) } catch (x) { out.push(f + ' ' + n + ' recusada ' + x.name) } }
  postMessage(out) }`
const srv = createServer((q, r) => { if (q.url === '/') { r.setHeader('content-type', 'text/html'); return r.end('<p>') } if (q.url === '/w.js') { r.setHeader('content-type', 'text/javascript'); return r.end(W) } try { r.end(readFileSync(S + q.url)) } catch { r.statusCode = 404; r.end() } }).listen(4290)
for (const m of [chromium, firefox]) { const b = await m.launch(); const p = await b.newPage(); await p.goto('http://localhost:4290/'); console.log('#', m.name(), b.version()); const r = await p.evaluate((l) => new Promise((ok) => { const w = new Worker('/w.js'); w.onmessage = (e) => ok(e.data); w.onerror = (e) => ok(['erro ' + e.message]); w.postMessage(l) }), [['pesadas/50mp-02.jpg', 8160, 6120, 390, 660], ['pesadas/50mp-02.jpg', 8160, 6120, 1000, 1000], ['pesadas/50mp-03.jpg', 8160, 6120, 660, 390], ['pesadas/12mp-02.jpg', 4000, 3000, 390, 660], ['pesadas/12mp-04.jpg', 4000, 3000, 1000, 1000]]); console.log(r.join('\n')); await b.close() }
srv.close()
