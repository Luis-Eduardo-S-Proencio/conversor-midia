import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '@playwright/test'
import { parseSubtitles } from '../../src/core/video/subtitles.ts'
import { expectNoAxeViolations } from './image-tool.ts'
import { RUN_TIMEOUT, action, chooseFiles, errorsOf, openTool, unzip, watchErrors, type Payload } from './kit-tool.ts'
import { horizontalOverflow, videoFixture } from './video-tool.ts'

// Transcrever áudio: os modelos de verdade (Whisper, detector de fala e os de voz, servidos pelo próprio site), com as
// gravações da voz do Windows (scripts/generate-speech-fixtures.ps1). Confere palavras-chave, não o texto exato. Cada
// teste começa sem nada guardado (contexto novo), então o primeiro uso sempre pergunta antes de baixar.

test.describe.configure({ timeout: 240_000 })

/** Transcrever leva mais que as outras ferramentas: os modelos são carregados a cada vez. */
const TRANSCRIBE_TIMEOUT = 180_000
const BOM = String.fromCharCode(0xfeff)

test.afterEach(({ page }) => {
  expect(errorsOf(page)).toEqual([])
})

const speech = async (name: string): Promise<Payload> => ({ name, mimeType: 'audio/wav', buffer: await readFile(fileURLToPath(new URL(`../fixtures/audio/${name}`, import.meta.url))) })

const plain = (text: string) =>
  text
    .toLocaleLowerCase('pt-BR')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')

/** Tudo o que o navegador pede, inclusive o Worker: nada pode sair do próprio site. */
function watchRequests(page: Page): string[] {
  const urls: string[] = []
  page.context().on('request', (request) => urls.push(request.url()))
  return urls
}

const outside = (urls: readonly string[], page: Page) => {
  const origin = new URL(page.url()).origin
  return urls.filter((url) => !url.startsWith('blob:') && !url.startsWith('data:') && new URL(url).origin !== origin)
}

const dialog = (page: Page) => page.getByRole('alertdialog', { name: 'Baixar os modelos de transcrição?' })

async function waitResult(page: Page) {
  const failure = page.getByRole('alert')
  const done = page.getByRole('heading', { name: 'Transcrição pronta' })
  await expect(done.or(failure).first()).toBeVisible({ timeout: TRANSCRIBE_TIMEOUT })
  if (await failure.isVisible()) throw new Error(`A ferramenta falhou: ${await failure.innerText()}`)
}

async function downloadOne(page: Page, name: string): Promise<Uint8Array> {
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: `Baixar ${name}`, exact: true }).click()])
  return new Uint8Array(await readFile(await file.path()))
}

/** Os testes usam a precisão Normal (92 MB); a alta, padrão no computador, baixa 256 MB. */
const normalPrecision = (page: Page) => page.getByRole('radio', { name: 'Normal' }).click()

const resultText = async (page: Page) => plain(await page.getByLabel('Texto do resultado').inputValue())

/** As opções não dependem da largura da tela: no Chromium do computador e no Firefox basta. */
const onlyOnce = (projectName: string) => test.skip(!['desktop', 'firefox'].includes(projectName), 'não depende da largura')

test('pergunta antes de baixar os modelos, transcreve e entrega texto, SRT e VTT; da segunda vez, não pergunta', async ({ page }) => {
  const requests = watchRequests(page)
  await openTool(page, '/audio/transcrever', 'Transcrever áudio')
  await chooseFiles(page, [await speech('fala-curta.wav')])
  // No computador, a alta precisão já vem escolhida; na tela de toque, a normal, que cabe na memória.
  const touch = await page.evaluate(() => matchMedia('(pointer: coarse)').matches)
  await expect(page.getByRole('radio', { name: touch ? 'Normal' : 'Alta' })).toBeChecked()
  await normalPrecision(page)
  // O tamanho dos modelos e a memória aparecem antes de começar.
  await expect(page.getByText(/os modelos de transcrição \(91,7 MB\).*800 MB de memória/).first()).toBeVisible()
  await expect(page.getByLabel('Idioma da fala')).toHaveValue('pt')
  await expect(page.getByRole('radio', { name: 'Normal' })).toBeChecked()
  await expect(page.getByRole('switch', { name: 'Separar quem fala' })).not.toBeChecked()

  await action(page, 'Transcrever').click()
  await expect(dialog(page)).toBeVisible()
  await expect(dialog(page)).toContainText('o modelo que reconhece a fala e o detector de fala: 91,7 MB')
  await expect(dialog(page)).toContainText('não é enviado')
  expect(requests.filter((url) => url.includes('/modelos/'))).toEqual([])
  await dialog(page).getByRole('button', { name: 'Baixar e transcrever' }).click()
  await waitResult(page)

  const text = await resultText(page)
  for (const word of ['bom dia', 'gravacao', 'teste', 'gato', 'sofa', 'sala']) expect(text).toContain(word)
  await expect(page.locator('h2:focus')).toHaveCount(1)
  // Sem separar quem fala, o texto não tem nomes.
  expect(text).not.toContain('pessoa 1')
  // Cada número diz o que conta.
  await expect(page.getByText(/^\d+ palavras$/)).toBeVisible()
  await expect(page.getByText(/^\d+ legendas?$/)).toBeVisible()

  const txt = Buffer.from(await downloadOne(page, 'fala-curta.txt')).toString('utf8')
  expect(plain(txt)).toContain('gravacao de teste')
  const srtBytes = await downloadOne(page, 'fala-curta.srt')
  // Com a marca de UTF-8: players antigos não trocam os acentos.
  expect([...srtBytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
  const srt = Buffer.from(srtBytes).toString('utf8')
  expect(srt.startsWith(BOM)).toBe(true)
  expect(srt.slice(1)).toMatch(/^1\n00:00:0\d,\d{3} --> 00:00:\d{2},\d{3}\n/)
  const cues = parseSubtitles(srt)
  expect(cues.length).toBeGreaterThan(1)
  expect(plain(cues.map((cue) => cue.text).join(' '))).toContain('sofa')
  for (const [index, cue] of cues.entries()) if (index > 0) expect(cue.start).toBeGreaterThanOrEqual(cues[index - 1]?.end ?? 0)
  const vtt = Buffer.from(await downloadOne(page, 'fala-curta.vtt')).toString('utf8')
  expect(vtt.startsWith('WEBVTT\n\n')).toBe(true)
  expect(parseSubtitles(vtt).map((cue) => cue.text)).toEqual(cues.map((cue) => cue.text))

  const [zip] = await Promise.all([page.waitForEvent('download'), action(page, 'Baixar 3 arquivos em ZIP').click()])
  expect(Object.keys(unzip(new Uint8Array(await readFile(await zip.path())))).toSorted()).toEqual(['fala-curta.srt', 'fala-curta.txt', 'fala-curta.vtt'])

  // Os modelos ficaram guardados: a próxima não pergunta nem baixa de novo.
  const before = requests.filter((url) => url.includes('/modelos/')).length
  await action(page, 'Escolher outro áudio').click()
  await chooseFiles(page, [await speech('fala-curta.wav')])
  await normalPrecision(page)
  await action(page, 'Transcrever').click()
  await waitResult(page)
  await expect(dialog(page)).toHaveCount(0)
  expect(requests.filter((url) => url.includes('/modelos/')).length).toBe(before)

  expect(outside(requests, page)).toEqual([])
  await expectNoAxeViolations(page)
  expect(await horizontalOverflow(page)).toBe(0)
})

test('"Agora não" não baixa nada', async ({ page }) => {
  const requests = watchRequests(page)
  await openTool(page, '/audio/transcrever', 'Transcrever áudio')
  await chooseFiles(page, [await speech('fala-curta.wav')])
  await normalPrecision(page)
  await action(page, 'Transcrever').click()
  await dialog(page).getByRole('button', { name: 'Agora não' }).click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(action(page, 'Transcrever')).toBeEnabled()
  expect(requests.filter((url) => url.includes('/modelos/') || url.includes('ort-wasm'))).toEqual([])
})

test('cancelar no meio para a transcrição e deixa começar de novo', async ({ page }) => {
  await openTool(page, '/audio/transcrever', 'Transcrever áudio')
  await chooseFiles(page, [await speech('fala-longa.wav')])
  await normalPrecision(page)
  await action(page, 'Transcrever').click()
  await dialog(page).getByRole('button', { name: 'Baixar e transcrever' }).click()
  await expect(page.getByRole('progressbar', { name: 'Transcrevendo' }).filter({ visible: true })).toBeVisible({ timeout: RUN_TIMEOUT })
  await action(page, 'Cancelar').click()
  await expect(action(page, 'Transcrever')).toBeEnabled()
  await expect(page.getByRole('heading', { name: 'Transcrição pronta' })).toHaveCount(0)
})

test('emenda as janelas de 30 s: a frase da borda sai uma vez, inteira', async ({ page }) => {
  await openTool(page, '/audio/transcrever', 'Transcrever áudio')
  await chooseFiles(page, [await speech('fala-longa.wav')])
  await normalPrecision(page)
  await action(page, 'Transcrever').click()
  await dialog(page).getByRole('button', { name: 'Baixar e transcrever' }).click()
  await waitResult(page)
  const text = await resultText(page)
  for (const word of ['primeira parte', 'sao paulo', 'nuvens', 'previsao para', 'ultima parte', 'proxima semana']) expect(text).toContain(word)
  expect(text.split('previsao')).toHaveLength(2)
  const srt = parseSubtitles(Buffer.from(await downloadOne(page, 'fala-longa.srt')).toString('utf8'))
  expect(srt.at(-1)?.end).toBeGreaterThan(35)
})

test('separar quem fala: cada pessoa com o nome no texto e nas legendas', async ({ page }, testInfo) => {
  onlyOnce(testInfo.project.name)
  await openTool(page, '/audio/transcrever', 'Transcrever áudio')
  await chooseFiles(page, [await speech('dialogo.wav')])
  await normalPrecision(page)
  await page.getByRole('switch', { name: 'Separar quem fala' }).check()
  await expect(page.getByText(/os modelos de transcrição \(91,7 MB, mais 7,8 MB para separar quem fala\)/).first()).toBeVisible()
  await action(page, 'Transcrever').click()
  await expect(dialog(page)).toContainText('o modelo que reconhece a fala, o detector de fala e os modelos que separam quem fala: 99,6 MB')
  await dialog(page).getByRole('button', { name: 'Baixar e transcrever' }).click()
  await waitResult(page)

  const text = await page.getByLabel('Texto do resultado').inputValue()
  expect(text).toMatch(/^Pessoa 1: /)
  const paragraphs = text.split('\n\n').map(plain)
  const speakerOf = (word: string) => new Set(paragraphs.filter((paragraph) => paragraph.includes(word)).map((paragraph) => paragraph.split(':')[0]))
  expect(speakerOf('padaria')).toEqual(new Set(['pessoa 1']))
  expect(speakerOf('futebol')).toEqual(new Set(['pessoa 2']))
  await expect(page.getByText('2 pessoas', { exact: true })).toBeVisible()

  const vtt = Buffer.from(await downloadOne(page, 'dialogo.vtt')).toString('utf8')
  expect(vtt).toContain('<v Pessoa 1>Pessoa 1: ')
  expect(vtt).toContain('<v Pessoa 2>Pessoa 2: ')
  const srt = parseSubtitles(Buffer.from(await downloadOne(page, 'dialogo.srt')).toString('utf8'))
  expect(srt[0]?.text).toMatch(/^Pessoa 1: /)
  expect(srt.some((cue) => cue.text.startsWith('Pessoa 2: '))).toBe(true)
})

test('"Detectar automaticamente" mostra o idioma, e a lista de nomes ajuda a escrevê-los', async ({ page }, testInfo) => {
  onlyOnce(testInfo.project.name)
  await openTool(page, '/audio/transcrever', 'Transcrever áudio')
  await chooseFiles(page, [await speech('fala-ingles.wav')])
  await normalPrecision(page)
  await page.getByLabel('Idioma da fala').selectOption('auto')
  await expect(page.getByText('O idioma é identificado pela primeira fala e aplicado à gravação inteira.')).toBeVisible()
  await action(page, 'Transcrever').click()
  await dialog(page).getByRole('button', { name: 'Baixar e transcrever' }).click()
  await waitResult(page)
  for (const word of ['good morning', 'weather', 'park']) expect(await resultText(page)).toContain(word)
  await expect(page.getByText('Inglês', { exact: true })).toBeVisible()

  await action(page, 'Escolher outro áudio').click()
  await chooseFiles(page, [await speech('nomes.wav')])
  await normalPrecision(page)
  await page.getByLabel('Idioma da fala').selectOption('pt')
  await page.getByLabel('Nomes e palavras difíceis (opcional)').fill('Kwiatkowski, Guarapuava, Wenceslau Pereira')
  await action(page, 'Transcrever').click()
  await waitResult(page)
  const text = await resultText(page)
  for (const word of ['kwiatkowski', 'guarapuava', 'reuniao']) expect(text).toContain(word)
})

test('vídeo aberto no Início: "Transcrever vídeo" leva o vídeo, e som sem fala não vira texto inventado', async ({ page }, testInfo) => {
  onlyOnce(testInfo.project.name)
  watchErrors(page)
  await page.goto('/')
  await page.locator('input[type="file"]').first().setInputFiles(videoFixture('segundos.mp4'))
  await page.getByRole('dialog', { name: 'O que fazer com este arquivo?' }).getByRole('link', { name: /^Transcrever vídeo/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Transcrever áudio', exact: true })).toBeVisible()
  await expect(page.getByText('segundos.mp4', { exact: true }).first()).toBeVisible()
  await normalPrecision(page)
  await action(page, 'Transcrever').click()
  await dialog(page).getByRole('button', { name: 'Baixar e transcrever' }).click()
  // O som do vídeo de teste é um apito: o detector de fala não deixa o modelo escrever nada.
  await expect(page.getByRole('alert').filter({ hasText: 'Nenhuma fala foi encontrada nesta gravação.' })).toBeVisible({ timeout: TRANSCRIBE_TIMEOUT })
})

test('arquivo que não é áudio é recusado antes de começar', async ({ page }) => {
  await openTool(page, '/audio/transcrever', 'Transcrever áudio')
  await chooseFiles(page, [{ name: 'falso.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('isto não é um áudio de verdade, só texto') }])
  await expect(page.getByRole('list', { name: 'Arquivos escolhidos' }).getByText(/^Não foi possível abrir o arquivo/)).toBeVisible()
  await expect(action(page, 'Transcrever')).toBeDisabled()
})

test('gravação de mais de 2 horas abre: não há limite de duração', async ({ page }) => {
  await openTool(page, '/audio/transcrever', 'Transcrever áudio')
  // 2 h e 1 min de silêncio de verdade (o leitor mede a duração pelo tamanho do arquivo): 8 bits a 1 kHz, uns 7 MB.
  const rate = 1000
  const samples = (2 * 3600 + 60) * rate
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + samples, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(rate, 24)
  header.writeUInt32LE(rate, 28)
  header.writeUInt16LE(1, 32)
  header.writeUInt16LE(8, 34)
  header.write('data', 36)
  header.writeUInt32LE(samples, 40)
  await chooseFiles(page, [{ name: 'aula.wav', mimeType: 'audio/wav', buffer: Buffer.concat([header, Buffer.alloc(samples, 128)]) }])
  await expect(page.getByText('2:01:00').first()).toBeVisible()
  await expect(action(page, 'Transcrever')).toBeEnabled()
})

test('motor sem os recursos (WebKit do Playwright no Windows): a ferramenta explica em vez de falhar', async ({ page }) => {
  await page.addInitScript(() => Reflect.deleteProperty(globalThis, 'OffscreenCanvas'))
  await page.goto('/audio/transcrever')
  await expect(page.getByText('Navegador sem suporte')).toBeVisible()
  await expect(page.locator('input[type="file"]')).toHaveCount(0)
})
