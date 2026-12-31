import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { expectPanel, openPanel, reveal } from './dock.ts'
import { addHiss, makeWav, pitch, readWav, rms } from './audio.ts'
import { expectNoAxeViolations } from './image-tool.ts'
import { errorsOf, unzip, watchErrors, type Downloaded, type Payload } from './kit-tool.ts'
import { horizontalOverflow, videoFixture } from './video-tool.ts'

// Editar áudio: cada função que era uma ferramenta (cortar, juntar, dividir, volume, velocidade, silêncio e ruído),
// conferida nas amostras do arquivo, e o que só o editor faz: vários cortes, várias mudanças numa exportação só,
// desfazer e refazer, ouvir antes de exportar.

test.describe.configure({ timeout: 120_000 })

test.afterEach(({ page }) => {
  expect(errorsOf(page)).toEqual([])
})

const EXPORT_TIMEOUT = 60_000
const exportSheet = (page: Page) => page.getByRole('dialog', { name: 'Exportar' })
const startHandle = (page: Page) => page.getByRole('slider', { name: 'Início do trecho' })
const endHandle = (page: Page) => page.getByRole('slider', { name: 'Fim do trecho' })
/** O botão de um som na faixa de baixo ("Mostrar 2. b.wav, 0:01"). */
const soundButton = (page: Page, name: string) => page.getByRole('button', { name: new RegExp(`^Mostrar (\\d+\\. )?${name.replaceAll('.', '\\.')}\\b`) })
const hasOffscreenCanvas = (page: Page) => page.evaluate(() => typeof OffscreenCanvas !== 'undefined')

/** Abre o editor com os sons (no grupo pedido pelo endereço). */
async function openEditor(page: Page, files: Payload[] | string[], query = '') {
  watchErrors(page)
  await page.goto(`/audio/editar${query}`)
  await expect(page.getByRole('heading', { level: 1, name: 'Editar áudio' })).toBeVisible()
  test.skip(!(await hasOffscreenCanvas(page)), 'Este motor não tem OffscreenCanvas (WebKit do Playwright no Windows), como nas outras ferramentas de som.')
  await page.locator('input[type="file"]').first().setInputFiles(files)
  await expect(startHandle(page)).toBeVisible({ timeout: 30_000 })
}

/** Marca um trecho (em segundos inteiros) pelas alças, com o teclado: o som inteiro marcado antes. */
async function mark(page: Page, start: number, end: number, duration: number) {
  await startHandle(page).focus()
  for (let press = 0; press < start; press += 1) await page.keyboard.press('Shift+ArrowRight')
  await endHandle(page).focus()
  for (let press = 0; press < duration - end; press += 1) await page.keyboard.press('Shift+ArrowLeft')
  await expect(startHandle(page)).toHaveAttribute('aria-valuenow', String(start))
  await expect(endHandle(page)).toHaveAttribute('aria-valuenow', String(end))
}

/** Exporta em WAV (ou no formato pedido) e baixa; o ZIP, com vários arquivos. Fecha o painel no fim. */
async function exportAudio(page: Page, { doneLabel = 'Áudio pronto', format = 'WAV' } = {}): Promise<Downloaded> {
  await page.getByRole('button', { name: 'Exportar', exact: true }).click()
  const sheet = exportSheet(page)
  await sheet.getByRole('radio', { name: format }).click()
  const start = sheet.getByRole('button', { name: 'Exportar', exact: true })
  // As medidas do som (pausas, nivelar, ruído) podem ainda estar sendo feitas.
  await expect(start).toBeEnabled({ timeout: 30_000 })
  await start.click()
  await expect(sheet.getByRole('heading', { name: doneLabel })).toBeFocused({ timeout: EXPORT_TIMEOUT })
  const [file] = await Promise.all([page.waitForEvent('download'), sheet.getByRole('button', { name: /^Baixar( \d+ arquivos em ZIP)?$/ }).click()])
  const downloaded = { name: file.suggestedFilename(), bytes: new Uint8Array(await readFile(await file.path())) }
  await sheet.getByRole('button', { name: 'Fechar', exact: true }).click()
  await expect(sheet).toHaveCount(0)
  return downloaded
}

test.describe('cortes', () => {
  test('ficar só com o trecho, marcado pelo teclado', async ({ page }) => {
    await openEditor(page, [makeWav([[300, 2], [600, 2]])])
    await mark(page, 2, 4, 4)
    await expect(page.getByText('Trecho: 0:02,00 a 0:04,00')).toBeVisible()
    await page.getByRole('button', { name: 'Manter apenas o trecho' }).click()
    const { name, bytes } = await exportAudio(page)
    expect(name).toBe('som-editado.wav')
    const sound = readWav(bytes)
    expect(sound.seconds).toBeCloseTo(2, 1)
    expect(Math.abs(pitch(sound, 0.3, 1.7) - 600)).toBeLessThan(5)
  })

  test('vários cortes no mesmo som; desfazer, refazer e devolver um deles', async ({ page }) => {
    await openEditor(page, [makeWav([[300, 1], [600, 1], [900, 1], [1200, 1]])])
    await mark(page, 1, 2, 4)
    await page.getByRole('button', { name: 'Remover o trecho' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Trecho removido.' })).toBeAttached()
    await mark(page, 3, 4, 4)
    await page.getByRole('button', { name: 'Remover o trecho' }).click()
    await expect(page.getByText('de 0:02,00')).toBeVisible()

    await page.getByRole('button', { name: 'Desfazer' }).click()
    await expect(page.getByText('de 0:03,00')).toBeVisible()
    await page.getByRole('button', { name: 'Refazer' }).click()
    await expect(page.getByText('de 0:02,00')).toBeVisible()

    const sound = readWav((await exportAudio(page)).bytes)
    expect(sound.seconds).toBeCloseTo(2, 1)
    expect(Math.abs(pitch(sound, 0.2, 0.8) - 300)).toBeLessThan(5)
    expect(Math.abs(pitch(sound, 1.2, 1.8) - 900)).toBeLessThan(5)

    await openPanel(page, 'Cortes')
    const removed = (await reveal(page.getByRole('list', { name: 'Partes removidas de som.wav' }))).getByRole('listitem')
    await expect(removed).toHaveCount(2)
    await page.getByRole('button', { name: 'Restaurar 0:03,00 a 0:04,00' }).click()
    await expect(removed).toHaveCount(1)
    await expect(page.getByText('de 0:03,00')).toBeVisible()
  })

  test('com o mouse, arrastar na onda marca o trecho; tocar leva a agulha', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'gesto de mouse: conferido no computador')
    await openEditor(page, [makeWav([[440, 10]])])
    const wave = page.getByRole('group', { name: 'Edição: som.wav' })
    const box = await wave.boundingBox()
    if (!box) throw new Error('sem a onda')
    const at = (fraction: number) => box.x + 25 + (box.width - 50) * fraction
    await page.mouse.move(at(0.2), box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(at(0.5), box.y + box.height / 2, { steps: 8 })
    await page.mouse.up()
    expect(Number(await startHandle(page).getAttribute('aria-valuenow'))).toBeCloseTo(2, 0)
    expect(Number(await endHandle(page).getAttribute('aria-valuenow'))).toBeCloseTo(5, 0)
    await page.mouse.click(at(0.8), box.y + box.height / 2)
    expect(Number(await page.getByRole('slider', { name: 'Posição' }).getAttribute('aria-valuenow'))).toBeCloseTo(8, 0)
  })

  test('não deixa tirar o som inteiro', async ({ page }) => {
    await openEditor(page, [makeWav([[440, 3]])])
    await mark(page, 1, 3, 3)
    await page.getByRole('button', { name: 'Remover o trecho' }).click()
    await mark(page, 0, 1, 3)
    await expect(page.getByRole('button', { name: 'Remover o trecho' })).toBeDisabled()
    await expect(page.getByText('Selecione apenas uma parte: não é possível remover o áudio inteiro.')).toBeVisible()
  })
})

test.describe('juntar', () => {
  test('na ordem, com pausa; mudar a ordem; um arquivo para cada', async ({ page }) => {
    await openEditor(page, [makeWav([[300, 1]], 'a.wav'), makeWav([[600, 1]], 'b.wav')])
    await expect(soundButton(page, 'b.wav')).toBeEnabled()
    await openPanel(page, 'Cortes')
    await (await reveal(page.getByRole('slider', { name: 'Pausa entre os áudios' }))).fill('1')
    const joined = await exportAudio(page)
    expect(joined.name).toBe('a-editado.wav')
    const sound = readWav(joined.bytes)
    expect(sound.seconds).toBeCloseTo(3, 1)
    expect(Math.abs(pitch(sound, 0.2, 0.8) - 300)).toBeLessThan(5)
    expect(rms(sound, 1.2, 1.8)).toBeLessThan(0.01)
    expect(Math.abs(pitch(sound, 2.2, 2.8) - 600)).toBeLessThan(5)

    await soundButton(page, 'b.wav').click()
    await page.getByRole('button', { name: 'Mover para antes' }).click()
    const reordered = readWav((await exportAudio(page)).bytes)
    expect(Math.abs(pitch(reordered, 0.2, 0.8) - 600)).toBeLessThan(5)
    expect(Math.abs(pitch(reordered, 2.2, 2.8) - 300)).toBeLessThan(5)

    await openPanel(page, 'Cortes')
    await (await reveal(page.getByRole('radio', { name: 'Um arquivo para cada' }))).click()
    await openPanel(page, 'Volume')
    await (await reveal(page.getByRole('slider', { name: 'Volume' }))).fill('6')
    const files = unzip((await exportAudio(page, { doneLabel: 'Áudios prontos' })).bytes)
    expect(Object.keys(files).toSorted()).toEqual(['a-editado.wav', 'b-editado.wav'])
    for (const bytes of Object.values(files)) expect(readWav(bytes).seconds).toBeCloseTo(1, 1)
  })

  test('pôr e tirar sons; sem nenhum, volta ao começo', async ({ page }) => {
    await openEditor(page, [makeWav([[300, 1]], 'a.wav')])
    await page.locator('input[type="file"]').first().setInputFiles([makeWav([[600, 1]], 'b.wav')])
    await expect(soundButton(page, 'b.wav')).toBeEnabled({ timeout: 30_000 })
    await soundButton(page, 'b.wav').click()
    await expect(page.getByRole('group', { name: 'Edição: b.wav' })).toBeVisible()
    await page.getByRole('button', { name: 'Remover b.wav' }).click()
    await expect(page.getByRole('group', { name: 'Edição: a.wav' })).toBeVisible()
    await page.getByRole('button', { name: 'Remover a.wav' }).click()
    await expect(page.getByRole('button', { name: 'Selecionar áudios' })).toBeFocused()
  })
})

test('dividir: nos tempos escritos, com conferência', async ({ page }) => {
  await openEditor(page, [makeWav([[300, 1], [600, 2]])])
  await openPanel(page, 'Cortes')
  await (await reveal(page.getByLabel('Dividir em partes'))).selectOption('points')
  await (await reveal(page.getByLabel('Tempos de corte'))).fill('0:09')
  await expect(await reveal(page.getByText('fica fora da duração').filter({ visible: true }).first())).toBeVisible()
  await (await reveal(page.getByLabel('Tempos de corte'))).fill('0:01')
  const files = unzip((await exportAudio(page, { doneLabel: 'Áudios prontos' })).bytes)
  expect(Object.keys(files).toSorted()).toEqual(['som-parte-1.wav', 'som-parte-2.wav'])
  expect(Object.keys(files).toSorted().map((name) => Math.round(readWav(files[name] ?? new Uint8Array()).seconds * 10) / 10)).toEqual([1, 2])
})

test('volume: aumentar 6 dB dobra o som; nivelar leva ao padrão', async ({ page }) => {
  await openEditor(page, [makeWav([[440, 2, 0.1]])], '?painel=volume')
  await openPanel(page, 'Volume')
  await (await reveal(page.getByRole('slider', { name: 'Volume' }))).fill('6')
  const louder = readWav((await exportAudio(page)).bytes)
  expect(rms(louder, 0.5, 1.5) / (0.1 / Math.SQRT2)).toBeCloseTo(1.995, 1)
  await openPanel(page, 'Volume')
  await (await reveal(page.getByRole('radio', { name: 'Nivelar' }))).click()
  await expect(await reveal(page.getByText(/^Neste áudio: \+/))).toBeVisible({ timeout: 30_000 })
  const leveled = readWav((await exportAudio(page)).bytes)
  expect(20 * Math.log10(rms(leveled, 0.5, 1.5))).toBeCloseTo(-16, 0)
})

test('velocidade: metade do tempo, com o mesmo tom; sem manter o tom, fica agudo', async ({ page }) => {
  await openEditor(page, [makeWav([[440, 4]])], '?painel=velocidade')
  await openPanel(page, 'Velocidade')
  await (await reveal(page.getByRole('slider', { name: 'Velocidade' }))).fill('2')
  await expect(await reveal(page.getByText('Duração final: 0:02,00'))).toBeVisible()
  const sound = readWav((await exportAudio(page)).bytes)
  expect(sound.seconds).toBeCloseTo(2, 1)
  expect(Math.abs(pitch(sound, 0.5, 1.5) - 440)).toBeLessThan(12)
  await openPanel(page, 'Velocidade')
  await (await reveal(page.getByRole('switch', { name: 'Manter o tom' }))).uncheck()
  const high = readWav((await exportAudio(page)).bytes)
  expect(high.seconds).toBeCloseTo(2, 1)
  expect(Math.abs(pitch(high, 0.5, 1.5) - 880)).toBeLessThan(12)
})

test.describe('limpeza', () => {
  test('as pausas longas saem, e a tela diz quanto', async ({ page }) => {
    await openEditor(page, [makeWav([[440, 1], [0, 3], [440, 1]])], '?painel=limpeza')
    await openPanel(page, 'Limpeza')
    await (await reveal(page.getByRole('switch', { name: 'Remover pausas longas' }))).check()
    await expect(await reveal(page.getByText('Neste áudio: 1 pausa, 0:02,80 a menos.'))).toBeVisible({ timeout: 30_000 })
    await expect(await reveal(page.getByText('Pausa removida'))).toBeVisible()
    const sound = readWav((await exportAudio(page)).bytes)
    expect(sound.seconds).toBeGreaterThan(2)
    expect(sound.seconds).toBeLessThan(2.5)
  })

  test('sem pausa com esses ajustes, o resultado avisa', async ({ page }) => {
    await openEditor(page, [makeWav([[440, 2]])], '?painel=limpeza')
    await openPanel(page, 'Limpeza')
    await (await reveal(page.getByRole('switch', { name: 'Remover pausas longas' }))).check()
    await page.getByRole('button', { name: 'Exportar', exact: true }).click()
    const sheet = exportSheet(page)
    await sheet.getByRole('radio', { name: 'WAV' }).click()
    await expect(sheet.getByRole('button', { name: 'Exportar', exact: true })).toBeEnabled({ timeout: 30_000 })
    await sheet.getByRole('button', { name: 'Exportar', exact: true }).click()
    await expect(sheet.getByText('Nenhuma pausa foi encontrada com esses ajustes.', { exact: false })).toBeVisible({ timeout: EXPORT_TIMEOUT })
  })

  test('reduzir ruído: o chiado baixa e o tom fica', async ({ page }) => {
    const payload = addHiss(makeWav([[0, 2], [440, 2, 0.4], [0, 2]]))
    const before = readWav(payload.buffer)
    await openEditor(page, [payload], '?painel=limpeza')
    await openPanel(page, 'Limpeza')
    await (await reveal(page.getByRole('switch', { name: 'Reduzir ruído' }))).check()
    const after = readWav((await exportAudio(page)).bytes)
    expect(after.seconds).toBeCloseTo(before.seconds, 1)
    expect(rms(after, 0.5, 1.5)).toBeLessThan(rms(before, 0.5, 1.5) * 0.35)
    expect(rms(after, 2.5, 3.5) / rms(before, 2.5, 3.5)).toBeGreaterThan(0.85)
  })
})

test.describe('o editor', () => {
  test('várias mudanças numa exportação só: corte, pausas, velocidade e volume', async ({ page }) => {
    await openEditor(page, [makeWav([[440, 1, 0.1], [0, 3], [440, 1, 0.1], [660, 2, 0.1]])])
    await mark(page, 5, 7, 7)
    await page.getByRole('button', { name: 'Remover o trecho' }).click()
    await openPanel(page, 'Limpeza')
    await (await reveal(page.getByRole('switch', { name: 'Remover pausas longas' }))).check()
    await openPanel(page, 'Velocidade')
    await (await reveal(page.getByRole('slider', { name: 'Velocidade' }))).fill('2')
    await openPanel(page, 'Volume')
    await (await reveal(page.getByRole('slider', { name: 'Volume' }))).fill('6')
    // 1 s de som, 0,2 s do que era a pausa e mais 1 s de som, no dobro da velocidade.
    const sound = readWav((await exportAudio(page)).bytes)
    expect(sound.seconds).toBeCloseTo(1.1, 1)
    expect(Math.abs(pitch(sound, 0.1, 0.45) - 440)).toBeLessThan(15)
    expect(Math.abs(pitch(sound, 0.65, 1) - 440)).toBeLessThan(15)
    expect(rms(sound, 0.1, 0.45) / (0.1 / Math.SQRT2)).toBeCloseTo(2, 0)
  })

  test('ouvir antes de exportar: a agulha anda, pausa e o original também toca', async ({ page }) => {
    await openEditor(page, [makeWav([[440, 6]])])
    await mark(page, 1, 3, 6)
    await page.getByRole('button', { name: 'Remover o trecho' }).click()
    const playhead = page.getByRole('slider', { name: 'Posição' })
    await page.getByRole('button', { name: 'Ouvir', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Pausar' })).toBeVisible()
    await expect.poll(async () => Number(await playhead.getAttribute('aria-valuenow')), { timeout: 15_000 }).toBeGreaterThan(0.3)
    await page.getByRole('button', { name: 'Pausar' }).click()
    await expect(page.getByRole('button', { name: 'Ouvir', exact: true })).toBeVisible()

    const original = page.getByRole('button', { name: 'Original' })
    await original.click()
    await expect(original).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByText('Original, sem as alterações')).toBeVisible()
    await expect(page.getByText('de 0:06,00')).toBeVisible()
    await page.getByRole('button', { name: 'Ouvir', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Pausar' })).toBeVisible()
    await page.getByRole('button', { name: 'Pausar' }).click()
    await original.click()
    await expect(page.getByText('de 0:04,00')).toBeVisible()
  })

  test('sem mudar nada, exportar fica desligado com o motivo', async ({ page }) => {
    await openEditor(page, [makeWav([[440, 1]])], '?painel=exportar')
    const sheet = exportSheet(page)
    await expect(sheet.getByRole('button', { name: 'Exportar', exact: true })).toBeDisabled()
    await expect(sheet.getByText('Faça alguma alteração no áudio antes de exportar.')).toBeVisible()
  })

  test('endereço antigo abre o grupo certo', async ({ page }) => {
    watchErrors(page)
    await page.goto('/audio/remover-silencio')
    await expect(page).toHaveURL(/\/audio\/editar\?painel=limpeza$/)
    test.skip(!(await hasOffscreenCanvas(page)), 'este motor não tem OffscreenCanvas')
    await page.locator('input[type="file"]').first().setInputFiles([makeWav([[440, 1]])])
    await expect(startHandle(page)).toBeVisible({ timeout: 30_000 })
    await expectPanel(page, 'Limpeza')
  })

  test('abre também o som de um vídeo', async ({ page }) => {
    await openEditor(page, [videoFixture('segundos.mp4')], '?painel=volume')
    await openPanel(page, 'Volume')
    await (await reveal(page.getByRole('slider', { name: 'Volume' }))).fill('3')
    const { name, bytes } = await exportAudio(page)
    expect(name).toBe('segundos-editado.wav')
    expect(readWav(bytes).seconds).toBeGreaterThan(4)
  })

  test('cancelar no meio volta às opções, e a tentativa seguinte funciona', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'precisa de um processamento longo e previsível: conferido no Chromium desktop')
    await openEditor(page, [makeWav([[440, 120, 0.2]], 'longo.wav')], '?painel=volume')
    await (await reveal(page.getByRole('slider', { name: 'Volume' }))).fill('3')
    await page.getByRole('button', { name: 'Exportar', exact: true }).click()
    const sheet = exportSheet(page)
    await sheet.getByRole('radio', { name: 'MP3' }).click()
    await sheet.getByRole('button', { name: 'Exportar', exact: true }).click()
    await expect(sheet.getByRole('progressbar', { name: 'Exportando' })).toBeVisible()
    await sheet.getByRole('button', { name: 'Cancelar' }).click()
    await expect(sheet.getByRole('button', { name: 'Exportar', exact: true })).toBeEnabled()
    await sheet.getByRole('radio', { name: 'WAV' }).click()
    await sheet.getByRole('button', { name: 'Exportar', exact: true }).click()
    await expect(sheet.getByRole('heading', { name: 'Áudio pronto' })).toBeVisible({ timeout: EXPORT_TIMEOUT })
  })

  test('remover um áudio já editado pergunta antes; sem edição nele, sai direto', async ({ page }) => {
    await openEditor(page, [makeWav([[300, 2]], 'a.wav'), makeWav([[600, 2]], 'b.wav')])
    await expect(soundButton(page, 'b.wav')).toBeEnabled()
    await mark(page, 1, 2, 2)
    await page.getByRole('button', { name: 'Remover o trecho' }).click()
    const ask = page.getByRole('alertdialog', { name: 'Remover a.wav?' })
    await page.getByRole('button', { name: 'Remover a.wav' }).click()
    await ask.getByRole('button', { name: 'Manter o áudio' }).click()
    await expect(soundButton(page, 'a.wav')).toBeVisible()

    await soundButton(page, 'b.wav').click()
    await page.getByRole('button', { name: 'Remover b.wav' }).click()
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    await expect(soundButton(page, 'b.wav')).toHaveCount(0)

    // O único que sobrou leva a edição inteira junto.
    await page.getByRole('button', { name: 'Remover a.wav' }).click()
    await ask.getByRole('button', { name: 'Remover', exact: true }).click()
    await expect(startHandle(page)).toHaveCount(0)
  })

  test('nivelar um áudio baixo demais diz que ele não chega ao volume dos outros', async ({ page }) => {
    await openEditor(page, [makeWav([[440, 2, 0.008]], 'baixo.wav'), makeWav([[440, 2, 0.5]], 'alto.wav')], '?painel=volume')
    await openPanel(page, 'Volume')
    await (await reveal(page.getByRole('radio', { name: 'Nivelar' }))).click()
    await expect(await reveal(page.getByText(/^Este áudio está muito baixo: o aumento máximo é de 20 dB, e ele ficará \d+(,\d)? dB abaixo do nível padrão\.$/))).toBeVisible({ timeout: 30_000 })
  })

  test('áudio incompleto: o aviso aparece ao abrir', async ({ page }) => {
    const whole = makeWav([[440, 6]], 'aula.wav')
    await openEditor(page, [{ ...whole, buffer: whole.buffer.subarray(0, 44 + 96_000 * 2) }])
    await expect(page.locator('[data-toast-region]').getByText(/^aula\.wav está incompleto ou danificado: apenas 0:02 de 0:06 podem ser usados/)).toBeVisible()
  })

  test('arquivo que não é som é recusado; junto de um bom, só o aviso', async ({ page }) => {
    watchErrors(page)
    await page.goto('/audio/editar')
    test.skip(!(await hasOffscreenCanvas(page)), 'este motor não tem OffscreenCanvas')
    const broken = makeWav([[440, 1]], 'estragado.wav')
    broken.buffer.fill(0xff, 12, 60)
    const input = page.locator('input[type="file"]').first()
    await input.setInputFiles([broken])
    await expect(page.getByRole('alert')).toContainText(/estragado\.wav: .*(Não foi possível ler o arquivo|não tem áudio|não suportad|Não foi possível abrir o arquivo)/, { timeout: 30_000 })
    await expectNoAxeViolations(page)
    await input.setInputFiles([broken, makeWav([[440, 1]])])
    await expect(startHandle(page)).toBeVisible({ timeout: 30_000 })
    await expect(page.getByRole('alert')).toContainText('estragado.wav')
    await page.getByRole('button', { name: 'Fechar aviso' }).click()
    await expect(page.getByRole('alert')).toHaveCount(0)
  })

  test('celular deitado: os botões do trecho não cobrem a onda, e o ícone do alto é o cheio', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'tela baixa de toque: conferido no celular')
    await page.setViewportSize({ width: 780, height: 360 })
    await openEditor(page, [makeWav([[440, 6]], 'a.wav')])
    await expect(page.locator('header span[data-tone]').first()).toHaveClass(/(^| )app-icon( |$)/)
    const wave = await page.getByRole('group', { name: 'Edição: a.wav' }).boundingBox()
    for (const name of ['Ouvir o trecho', 'Remover o trecho', 'Manter apenas o trecho']) {
      const box = await page.getByRole('button', { name }).boundingBox()
      expect(box?.x ?? 0, name).toBeGreaterThanOrEqual((wave?.x ?? 0) + (wave?.width ?? 0))
      expect((box?.y ?? 0) + (box?.height ?? 0), name).toBeLessThanOrEqual(360)
    }
    expect(await horizontalOverflow(page)).toBe(0)
    await expectNoAxeViolations(page)
  })

  test('cada grupo: sem violações de acessibilidade, sem rolagem lateral e com alvos de toque de 44 px', async ({ page }, testInfo) => {
    test.skip(!['desktop', 'tablet', 'mobile'].includes(testInfo.project.name), 'o axe independe do motor: conferido no Chromium, nas três larguras')
    await openEditor(page, [makeWav([[440, 1], [0, 2], [440, 3]], 'a.wav'), makeWav([[300, 2]], 'b.wav')])
    await expect(soundButton(page, 'b.wav')).toBeEnabled()
    expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0)

    const check = async (label: string) => {
      await expectNoAxeViolations(page)
      expect(await horizontalOverflow(page), label).toBe(0)
      if (testInfo.project.name === 'desktop') return
      const small = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('a, button, input, select, [role="radio"], [role="tab"]')]
          .filter((element) => !element.closest('p, [inert]') && element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden')
          .map((element) => ({ text: element.getAttribute('aria-label') ?? element.textContent?.trim() ?? '', height: (element.closest('label') ?? element).getBoundingClientRect().height }))
          .filter(({ height }) => height > 1 && height < 43.5),
      )
      expect(small, label).toEqual([])
    }

    await mark(page, 1, 3, 6)
    await page.getByRole('button', { name: 'Remover o trecho' }).click()
    await check('trecho tirado')
    for (const name of ['Cortes', 'Volume', 'Velocidade', 'Limpeza']) {
      await openPanel(page, name)
      if (name === 'Cortes') {
        await (await reveal(page.getByLabel('Dividir em partes'))).selectOption('points')
        await (await reveal(page.getByLabel('Tempos de corte'))).fill('0:01')
      }
      if (name === 'Volume') await (await reveal(page.getByRole('radio', { name: 'Nivelar' }))).click()
      if (name === 'Limpeza') {
        await (await reveal(page.getByRole('switch', { name: 'Reduzir ruído' }))).check()
        await (await reveal(page.getByRole('switch', { name: 'Remover pausas longas' }))).check()
      }
      await check(name)
    }
    await page.getByRole('button', { name: 'Exportar', exact: true }).click()
    await expect(exportSheet(page)).toBeVisible()
    await check('Exportar')
  })
})
