// 15 fotos de 12 MP e 15 de 50 MP, todas diferentes, com grão e traços finos (peso de câmera).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
const { chromium } = createRequire('C:/Users/EXCELLENCE/Documents/Programas/conversor-midia/melhorar-imagem/package.json')('@playwright/test')
const S = process.env.PASTA // pasta temporária da sessão, com barras normais; as fotos ficam em PASTA/pesadas
mkdirSync(`${S}/pesadas`, { recursive: true })
const b = await chromium.launch()
const lane = async (list) => { const p = await b.newPage(); for (const [tipo, W, H, i] of list) {
  const src = readFileSync(new URL(`./fotos-base/lote-0${(i % 4) + 1}.jpg`, import.meta.url)).toString('base64')
  const out = await p.evaluate(async ([src, W, H, i]) => {
    const im = await createImageBitmap(await (await fetch('data:image/jpeg;base64,' + src)).blob())
    const c = new OffscreenCanvas(W, H), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'
    const z = 1 + (i % 5) * 0.12, sw = im.width / z, sh = Math.min(im.height, (sw * H) / W); x.drawImage(im, (im.width - sw) * ((i % 3) / 2), (im.height - sh) / 2, sw, sh, 0, 0, W, H)
    const n = new OffscreenCanvas(512, 512), y = n.getContext('2d'), d = y.createImageData(512, 512); let s = 7 + i * 991
    for (let k = 0; k < d.data.length; k += 4) { s = (s * 1103515245 + 12345) & 0x7fffffff; const v = (s >> 16) & 255; d.data[k] = d.data[k + 1] = d.data[k + 2] = v; d.data[k + 3] = 20 } y.putImageData(d, 0, 0)
    x.fillStyle = x.createPattern(n, 'repeat'); x.fillRect(0, 0, W, H)
    x.strokeStyle = `hsl(${i * 24} 90% 60%)`; for (let k = 0; k < 60; k++) { x.lineWidth = 1 + (k % 6) * 2; x.beginPath(); x.moveTo(W * 0.3 + k * W / 160, H * 0.25); x.lineTo(W * 0.35 + k * W / 200, H * 0.75); x.stroke() }
    x.fillStyle = '#fff'; x.font = `bold ${H / 9}px Arial`; x.fillText('Foto ' + (i + 1), W * 0.36, H * 0.55)
    const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 })).arrayBuffer()); c.width = 0; let t = ''; for (let k = 0; k < u.length; k += 32768) t += String.fromCharCode(...u.subarray(k, k + 32768)); return btoa(t)
  }, [src, W, H, i]); writeFileSync(`${S}/pesadas/${tipo}-${String(i + 1).padStart(2, '0')}.jpg`, Buffer.from(out, 'base64')) } }
const all = []; for (let i = 0; i < 20; i++) { all.push(['12mp', 4000, 3000, i]); all.push(['50mp', 8160, 6120, i]) }
await Promise.all([0, 1, 2].map((k) => lane(all.filter((_, i) => i % 3 === k)))); await b.close()
