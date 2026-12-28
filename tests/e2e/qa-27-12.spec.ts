import { ALL_FORMATS, BufferSource, Input } from 'mediabunny'
import { expect, test } from '@playwright/test'
import { makeWav, readWav } from './audio.ts'
import { action, chooseFiles, documentFixture, documentPayload, errorsOf, loadPdf, makePdf, openTool, process, unzip } from './kit-tool.ts'
import { OPEN_TIMEOUT, videoFixture } from './video-tool.ts'

// Os defeitos do relatório de QA de 27/12/2026 que não cabem num teste já existente, na ordem do relatório.

test.describe.configure({ timeout: 90_000 })

test.afterEach(({ page }) => {
  expect(errorsOf(page)).toEqual([])
})

const MODULES = /M\d+ \d+h1v1h-1z/g

test.describe('QR Code', () => {
  test('texto longo entra inteiro; o que não cabe é avisado, e nada é cortado', async ({ page }) => {
    await openTool(page, '/utilitarios/qr-code', 'Gerador de QR Code')
    await page.getByRole('combobox', { name: 'Conteúdo' }).selectOption('text')
    const field = page.getByRole('textbox', { name: 'Texto', exact: true })

    // Antes, a partir da letra 1.501 o texto era cortado sem aviso.
    await field.fill('a'.repeat(2000))
    await expect(field).toHaveValue('a'.repeat(2000))
    const files = unzip((await process(page, 'Gerar QR Code')).bytes)
    const svg = Buffer.from(files['qr-code.svg'] as Uint8Array).toString()
    // 2.000 letras na resistência Média pedem a versão 38 (169 módulos de lado, mais a margem de 4).
    expect(svg).toContain('viewBox="0 0 177 177"')
    expect([...svg.matchAll(MODULES)].length).toBeGreaterThan(10_000)

    await action(page, 'Alterar opções').click()
    await field.fill('a'.repeat(3000))
    await expect(field).toHaveValue('a'.repeat(3000))
    await expect(field).toHaveAccessibleDescription(/ocupa 3\.000 caracteres, e cabem até 2\.331/)
    await expect(action(page, 'Gerar QR Code')).toBeDisabled()
  })

  test('Wi-Fi sem senha, e-mail e telefone inválidos dizem o que corrigir', async ({ page }) => {
    await openTool(page, '/utilitarios/qr-code', 'Gerador de QR Code')
    const kind = page.getByRole('combobox', { name: 'Conteúdo' })
    const start = action(page, 'Gerar QR Code')

    await kind.selectOption('wifi')
    await page.getByLabel('Nome da rede').fill('Casa')
    await expect(page.getByText('Informe a senha da rede ou escolha "Sem senha".').filter({ visible: true })).toBeVisible()
    await expect(start).toBeDisabled()
    await page.getByRole('radio', { name: 'Sem senha' }).click()
    await expect(start).toBeEnabled()

    await kind.selectOption('email')
    await page.getByLabel('E-mail', { exact: true }).fill('nome@')
    await expect(page.getByLabel('E-mail', { exact: true })).toHaveAccessibleDescription(/e-mail completo/)
    await expect(start).toBeDisabled()

    await kind.selectOption('phone')
    await page.getByLabel('Telefone', { exact: true }).fill('meu número')
    await expect(page.getByLabel('Telefone', { exact: true })).toHaveAccessibleDescription(/apenas números/)
    await expect(start).toBeDisabled()
  })
})

test('código de barras: o aviso da GS1 é só dos códigos de produto', async ({ page }) => {
  await openTool(page, '/utilitarios/codigo-de-barras', 'Código de barras')
  await expect(page.getByText(/registrado na GS1/).first()).toBeAttached()
  await page.getByRole('combobox', { name: 'Tipo' }).selectOption('code128')
  await expect(page.getByText(/GS1/)).toHaveCount(0)
})

for (const { mode, label, button, left } of [
  { mode: 'extrair', label: 'Páginas a extrair', button: /^Extrair/, left: 2 },
  { mode: 'excluir', label: 'Páginas a excluir', button: /^Excluir/, left: 2 },
]) {
  test(`Organizar PDF: digitar um intervalo em "${label}" já seleciona`, async ({ page }) => {
    await openTool(page, `/documentos/organizar?modo=${mode}`, mode === 'extrair' ? 'Extrair páginas' : 'Excluir páginas')
    await chooseFiles(page, [await makePdf(['Um', 'Dois', 'Três', 'Quatro'])])
    const field = page.getByLabel(label)
    // Letra por letra, sem sair do campo: antes, nada era selecionado até o foco sair dele.
    await field.pressSequentially('1-2')
    await expect(field).toHaveValue('1-2')
    await expect(field).toBeFocused()
    await expect(action(page, button)).toBeEnabled()

    // Um intervalo que não existe explica, sem perder o que foi digitado.
    await field.fill('1-9')
    await expect(field).toHaveValue('1-9')
    await expect(field).toHaveAccessibleDescription(/páginas de 1 a 4/)
    await field.fill('2-3')
    const file = await process(page, button)
    expect((await loadPdf(file.bytes)).getPageCount()).toBe(left)
  })
}

test('comprimir áudio: sem "+279%"; o que não diminuiria é explicado antes', async ({ page }) => {
  await openTool(page, '/audio/converter', 'Converter áudio')
  await chooseFiles(page, [makeWav([[440, 1]])])
  await page.getByRole('combobox', { name: 'Qualidade' }).selectOption('64')
  const small = await process(page, 'Converter')

  await openTool(page, '/audio/comprimir', 'Comprimir áudio')
  await chooseFiles(page, [{ name: 'pequeno.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from(small.bytes) }])
  await page.getByRole('radio', { name: 'OGG' }).click()
  await page.getByRole('combobox', { name: 'Qualidade' }).selectOption('256')
  await expect(page.getByText(/não ficaria menor|nenhuma qualidade o reduziria/).filter({ visible: true }).first()).toBeVisible()
  await expect(page.getByText(/\+\d+%/)).toHaveCount(0)
  await expect(action(page, 'Comprimir')).toBeDisabled()
})

test('extrair áudio de um vídeo sem áudio: botão desligado, com o motivo na tela e no leitor de tela', async ({ page }) => {
  await page.goto('/videos/converter?saida=som')
  await page.locator('input[type="file"]').first().setInputFiles(videoFixture('girado.mp4'))
  await expect(page.getByText('Este vídeo não tem áudio')).toBeVisible({ timeout: OPEN_TIMEOUT })
  await expect(action(page, 'Extrair áudio')).toBeDisabled()
  await expect(page.getByRole('status').filter({ hasText: 'Ele não tem áudio para extrair.' })).toBeAttached()
  await expect(page.getByText('Vídeo pronto para extrair áudio.')).toHaveCount(0)
})

test('Editar áudio: o corte digitado, só com o teclado', async ({ page }) => {
  await page.goto('/audio/editar')
  test.skip(!(await page.evaluate(() => typeof OffscreenCanvas !== 'undefined')), 'Este motor não tem OffscreenCanvas.')
  await page.locator('input[type="file"]').first().setInputFiles([makeWav([[300, 2], [600, 2]])])
  await expect(page.getByRole('slider', { name: 'Início do trecho' })).toBeVisible({ timeout: 30_000 })
  const wide = (page.viewportSize()?.width ?? 0) >= 1024
  if (!wide) await page.getByRole('group', { name: 'Grupos de edição' }).getByRole('button', { name: 'Cortes' }).press('Enter')
  const start = page.getByRole('textbox', { name: 'Início', exact: true })
  const end = page.getByRole('textbox', { name: 'Fim', exact: true })
  await start.fill('0:01')
  await end.fill('9')
  await expect(end).toHaveAccessibleDescription(/de 0:01,05 a 0:04,00/)
  await end.fill('0:03,50')
  await end.press('Tab')
  await expect(page.getByRole('slider', { name: 'Início do trecho', includeHidden: true })).toHaveAttribute('aria-valuetext', '0:01,00')
  await expect(page.getByRole('slider', { name: 'Fim do trecho', includeHidden: true })).toHaveAttribute('aria-valuetext', '0:03,50')
  if (!wide) await page.getByRole('dialog').getByRole('button', { name: 'Fechar', exact: true }).press('Enter')
  // Enquanto o painel desce, ele ainda cobre a tela, e a tecla não chega ao botão de trás.
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: 'Remover o trecho' }).press('Enter')
  await page.getByRole('button', { name: 'Exportar', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: 'Exportar' })
  await sheet.getByRole('radio', { name: 'WAV' }).click()
  await sheet.getByRole('button', { name: 'Exportar', exact: true }).click()
  await expect(sheet.getByRole('heading', { name: 'Áudio pronto' })).toBeFocused({ timeout: 60_000 })
  const [file] = await Promise.all([page.waitForEvent('download'), sheet.getByRole('button', { name: 'Baixar', exact: true }).click()])
  const { readFile } = await import('node:fs/promises')
  expect(readWav(new Uint8Array(await readFile(await file.path()))).seconds).toBeCloseTo(1.5, 1)
})

/** Um vídeo de ruído (não comprime), feito pelo navegador com o Mediabunny servido só para o teste. */
test('comprimir vídeo granulado: a estimativa é a que o arquivo cumpre', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Só o Chromium de teste respeita a taxa do H.264.')
  const { readFile } = await import('node:fs/promises')
  const { fileURLToPath } = await import('node:url')
  await page.route('**/teste-mediabunny.js', async (route) => route.fulfill({ contentType: 'text/javascript', body: await readFile(fileURLToPath(new URL('../../node_modules/mediabunny/dist/bundles/mediabunny.min.mjs', import.meta.url))) }))
  await page.goto('/sobre')
  const base64 = await page.evaluate(async () => {
    const path = '/teste-mediabunny.js'
    const kit = (await import(/* @vite-ignore */ path)) as typeof import('mediabunny')
    const output = new kit.Output({ format: new kit.Mp4OutputFormat(), target: new kit.BufferTarget() })
    const canvas = new OffscreenCanvas(640, 360)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Sem canvas')
    const source = new kit.CanvasSource(canvas, { codec: 'avc', quality: new kit.Quality({ bitrate: 20_000_000 }) })
    output.addVideoTrack(source, { frameRate: 30 })
    await output.start()
    const image = context.createImageData(640, 360)
    const pixels = new Uint32Array(image.data.buffer)
    let seed = 7
    for (let frame = 0; frame < 60; frame += 1) {
      for (let index = 0; index < pixels.length; index += 1) {
        seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) | 0
        pixels[index] = seed | 0xff000000
      }
      context.putImageData(image, 0, 0)
      await source.add(frame / 30, 1 / 30)
    }
    await output.finalize()
    let text = ''
    const bytes = new Uint8Array(output.target.buffer ?? new ArrayBuffer(0))
    for (let at = 0; at < bytes.length; at += 8192) text += String.fromCharCode(...bytes.subarray(at, at + 8192))
    return btoa(text)
  })
  const buffer = Buffer.from(base64, 'base64')
  await page.goto('/videos/comprimir')
  await page.locator('input[type="file"]').first().setInputFiles({ name: 'ruido.mp4', mimeType: 'video/mp4', buffer })
  await expect(page.getByRole('radiogroup', { name: 'Nível' })).toBeVisible({ timeout: 30_000 })
  await page.getByRole('radio', { name: 'Forte' }).click()
  // "3,7 MB · −28%" ou "5,2 MB · sem redução": antes, prometia mais de 90% a menos.
  const estimate = await page.getByRole('definition').filter({ hasText: / MB · / }).innerText()
  const promised = Number(estimate.split(' ')[0]?.replace(',', '.')) * 1024 * 1024
  await page.getByRole('button', { name: 'Comprimir', exact: true }).filter({ visible: true }).first().click()
  await expect(page.getByRole('button', { name: 'Baixar vídeo' }).filter({ visible: true }).first()).toBeVisible({ timeout: 60_000 })
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Baixar vídeo' }).filter({ visible: true }).first().click()])
  const bytes = await readFile(await file.path())
  expect(bytes.length).toBeLessThanOrEqual(buffer.length)
  expect(Math.abs(bytes.length / promised - 1)).toBeLessThan(0.35)
  expect(await new Input({ source: new BufferSource(new Uint8Array(bytes)), formats: ALL_FORMATS }).computeDuration()).toBeCloseTo(2, 1)
})

test.describe('achados baixos', () => {
  test('Proteger PDF: senha só com espaços é recusada', async ({ page }) => {
    await openTool(page, '/documentos/proteger', 'Proteger PDF')
    await chooseFiles(page, [await makePdf(['Oi'])])
    const field = page.getByLabel(/^Senha para abrir/).first()
    await field.fill('    ')
    await expect(page.getByText('A senha não pode ter apenas espaços.').first()).toBeVisible()
    await expect(action(page, 'Proteger PDF')).toBeDisabled()
    await field.fill('a b c d')
    await page.getByLabel('Repita a senha').fill('a b c d')
    await expect(action(page, 'Proteger PDF')).toBeEnabled()
  })

  test('Unidades: par comum ao trocar a grandeza e aviso no valor que não existe', async ({ page }) => {
    await openTool(page, '/utilitarios/unidades', 'Conversor de unidades')
    await page.getByLabel('Grandeza').selectOption('mass')
    await expect(page.getByRole('combobox', { name: 'De', exact: true })).toHaveValue('kg')
    await expect(page.getByRole('combobox', { name: 'Para', exact: true })).toHaveValue('lb')
    await page.getByLabel('Grandeza').selectOption('temperature')
    await page.getByRole('textbox', { name: 'Valor' }).fill('-300')
    await expect(page.getByText('Esta temperatura não existe: está abaixo do zero absoluto (−273,15 °C).')).toBeVisible()
    await page.getByRole('textbox', { name: 'Valor' }).fill('-10')
    await expect(page.getByText(/zero absoluto/)).toHaveCount(0)
  })

  test('Converter PDF: o endereço segue o arquivo aberto, e recarregar fica na mesma conversão', async ({ page }) => {
    await openTool(page, '/documentos/converter?para=word', 'PDF para Word')
    await chooseFiles(page, [documentFixture('relatorio.docx')])
    await expect(page.getByRole('heading', { level: 1, name: 'Word para PDF' })).toBeVisible({ timeout: 30_000 })
    await expect(page).toHaveURL(/\?de=word$/)
    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: 'Word para PDF' })).toBeVisible()
  })

  test('Converter PDF: um PDF chamado .docx não gera um arquivo com o mesmo nome', async ({ page }) => {
    await openTool(page, '/documentos/converter?para=word', 'PDF para Word')
    await chooseFiles(page, [{ ...(await documentPayload('relatorio.pdf')), name: 'contrato.docx' }])
    expect((await process(page, 'Converter para Word')).name).toBe('contrato-convertido.docx')
  })

  test('Criar ZIP com um arquivo vazio no meio: o vazio é recusado, e o botão funciona com o resto', async ({ page }) => {
    await openTool(page, '/utilitarios/compactar', 'Compactar e extrair ZIP')
    await chooseFiles(page, [{ name: 'vazio.txt', mimeType: 'text/plain', buffer: Buffer.alloc(0) }])
    await expect(page.getByText(/vazio\./).first()).toBeVisible()
    await expect(action(page, 'Criar ZIP')).toBeDisabled()
    await chooseFiles(page, [{ name: 'ola.txt', mimeType: 'text/plain', buffer: Buffer.from('olá') }])
    expect(Object.keys(unzip((await process(page, 'Criar ZIP')).bytes))).toEqual(['ola.txt'])
  })

  test('Converter áudio: avisa quando o arquivo cresce', async ({ page }) => {
    await openTool(page, '/audio/converter', 'Converter áudio')
    // 8 kHz em 8 bits são 64 kbit/s: em MP3, na qualidade padrão, o mesmo som cresce.
    const data = Buffer.from(Array.from({ length: 24_000 }, (_, index) => 128 + Math.round(60 * Math.sin((2 * Math.PI * 440 * index) / 8000))))
    const header = Buffer.from(makeWav([]).buffer.subarray(0, 44))
    header.writeUInt32LE(36 + data.length, 4)
    header.writeUInt32LE(8000, 24)
    header.writeUInt32LE(8000, 28)
    header.writeUInt16LE(1, 32)
    header.writeUInt16LE(8, 34)
    header.writeUInt32LE(data.length, 40)
    await chooseFiles(page, [{ name: 'telefone.wav', mimeType: 'audio/wav', buffer: Buffer.concat([header, data]) }])
    await expect(action(page, 'Converter')).toBeEnabled({ timeout: 30_000 })
    const { bytes } = await process(page, 'Converter')
    expect(bytes.length).toBeGreaterThan(24_044)
    await expect(page.getByText(/O arquivo ficou maior que o original \(de .+ para .+\), sem ganho de qualidade\./)).toBeVisible()
  })
})
