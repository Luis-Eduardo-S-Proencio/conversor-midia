import { expect, type Locator, type Page } from '@playwright/test'

// Os grupos dos editores nas duas telas: no computador, o painel ao lado; no celular e no tablet, a barra de duas linhas
// (components/ui/dock.tsx), em que cada controle abre com um toque no botão dele. O Editar vídeo tem uma tela própria no
// celular (features/video-tools/edit/phone): cada parte de um grupo do computador é um painel, aberto pelo nome dele.

export const isWide = (page: Page) => (page.viewportSize()?.width ?? 0) >= 1024

/** O grupo aberto: o painel do computador ou as duas linhas da barra. */
export const panel = (page: Page, name: string): Locator => (isWide(page) ? page.getByRole('tabpanel', { name, exact: true }) : page.locator('[data-dock-control], [data-dock-actions], [data-dock-row], [data-dock-hint], [data-phone-panel]'))

/* Editar vídeo no celular */

const zone = (page: Page) => page.locator('[data-phone-zone]')
const sheet = (page: Page) => page.locator('[data-phone-panel]')

/** Onde ficou cada parte dos grupos do computador: os botões da tela, os que não estão nela atrás de "Mais". */
const VIDEO_PLACES: Record<string, readonly string[]> = {
  Edição: ['Ao contrário', 'Dividir em arquivos', 'Vídeos'],
  Velocidade: ['Velocidade'],
  Áudio: ['Áudio do vídeo'],
  'Texto e legendas': ['Imagens', 'Legendas', 'Marca d’água'],
  Efeitos: ['Filtros'],
  Enquadramento: ['Girar e recortar', 'Formato', 'Zoom'],
}
const ON_SCREEN = ['Cortar', 'Música', 'Ordem', 'Filtros', 'Formato']
const lastGroup = new WeakMap<Page, string>()

/** Fecha o painel aberto no Editar vídeo do celular. */
export async function closeSheet(page: Page) {
  if ((await sheet(page).count()) === 0) return
  await sheet(page).getByRole('button', { name: 'Pronto', exact: true }).click()
  await expect(sheet(page)).toHaveCount(0)
}

/** Abre uma opção do vídeo inteiro pelo nome dela: larga o que estiver selecionado e, se preciso, passa por "Mais". */
export async function openVideoOption(page: Page, name: string) {
  await closeSheet(page)
  const bar = zone(page).getByRole('toolbar')
  const done = bar.getByRole('button', { name: 'Pronto', exact: true })
  if ((await done.count()) > 0) await done.click()
  if (!ON_SCREEN.includes(name)) await bar.getByRole('button', { name: 'Mais', exact: true }).click()
  await (ON_SCREEN.includes(name) ? bar : sheet(page)).getByRole('button', { name, exact: true }).click()
  await expect(sheet(page)).toBeVisible()
}

/** Procura um controle nos painéis do vídeo, começando pelos do grupo pedido por último. */
async function openVideoPlaces(page: Page, target: Locator) {
  const group = VIDEO_PLACES[lastGroup.get(page) ?? ''] ?? []
  for (const name of new Set([...group, ...Object.values(VIDEO_PLACES).flat()])) {
    await openVideoOption(page, name)
    if (await shown(target)) return
  }
}

const bar = (page: Page, name: string) => page.locator('[data-editor-bar]').and(page.getByRole('group', { name, exact: true }))

/** Confere que o grupo está aberto (e, no celular, que nada cobre a prévia). */
export async function expectPanel(page: Page, name: string) {
  if ((await zone(page).count()) > 0) return expect(sheet(page)).toBeVisible()
  await expect(isWide(page) ? panel(page, name) : bar(page, name)).toBeVisible()
  if (!isWide(page)) await expect(page.getByRole('dialog')).toHaveCount(0)
}

/** Volta aos grupos (no computador, o painel fica). */
export async function backToGroups(page: Page) {
  if (isWide(page)) return
  if ((await zone(page).count()) > 0) return closeSheet(page)
  const back = page.getByRole('button', { name: /^Voltar (aos grupos|a .+)$/ })
  // Dentro de um conjunto (Cabeçalho e rodapé), o primeiro Voltar sai dele.
  while ((await back.count()) > 0) await back.click()
  await expect(page.getByRole('group', { name: 'Grupos de edição' })).toBeVisible()
}

export async function openPanel(page: Page, name: string): Promise<Locator> {
  if (isWide(page)) await page.getByRole('tab', { name, exact: true }).click()
  else {
    await expect(page.locator('[data-editor-bar], [data-phone-zone]')).toBeVisible({ timeout: 30_000 })
    if ((await zone(page).count()) > 0) {
      lastGroup.set(page, name)
      await openVideoOption(page, VIDEO_PLACES[name]?.[0] ?? name)
      return panel(page, name)
    }
  }
  if (!isWide(page) && !(await bar(page, name).isVisible())) {
    await backToGroups(page)
    await page.getByRole('group', { name: 'Grupos de edição' }).getByRole('button', { name, exact: true }).click()
  }
  await expectPanel(page, name)
  return panel(page, name)
}

const CHIP_OF_OPTION = '[data-chip][aria-expanded]'
/** O controle à vista, e não o botão que o abre, que tem o mesmo nome. */
const visible = (target: Locator) => target.and(target.page().locator(`:not(${CHIP_OF_OPTION})`)).filter({ visible: true })
const shown = async (target: Locator) => (await visible(target).count()) > 0

/** Abre, um a um, os botões da barra até o controle aparecer, começando pelos que têm o nome dele. */
async function openOptions(page: Page, target: Locator): Promise<boolean> {
  const wanted = String(target)
  const back = page.getByRole('button', { name: 'Voltar às ações' })
  const chips = page.locator(`:is([data-dock-actions], [data-dock-row]) ${CHIP_OF_OPTION}:visible:enabled`)
  // Primeiro, sem nada aberto: as ações do selecionado ou a dica.
  const open = page.locator(`${CHIP_OF_OPTION}[aria-expanded="true"]:visible`)
  if ((await back.count()) > 0) await back.click()
  else if ((await open.count()) > 0) await open.click()
  if (await shown(target)) return true
  const names = await chips.evaluateAll((items) => items.map((chip) => chip.getAttribute('aria-label') ?? chip.textContent ?? ''))
  for (const name of names.toSorted((a, b) => Number(wanted.includes(b)) - Number(wanted.includes(a)))) {
    if ((await back.count()) > 0) await back.click()
    const chip = chips.and(page.getByRole('button', { name, exact: true })).first()
    if ((await chip.count()) === 0 || (await chip.getAttribute('aria-expanded')) === 'true') continue
    await chip.click()
    if (await shown(target)) return true
  }
  return false
}

/** Um controle de um grupo aberto: no computador, já está à vista; na barra, abre o botão que o mostra. */
export async function reveal(target: Locator): Promise<Locator> {
  const page = target.page()
  if ((await zone(page).count()) > 0) {
    // A opção pode estar chegando à tela (o arquivo acabou de abrir): só depois se procura nos outros painéis.
    if (!(await target.first().waitFor({ state: 'visible', timeout: 400 }).then(() => true, () => false))) await openVideoPlaces(page, target)
    return visible(target)
  }
  if (isWide(page) || (await page.locator('[data-dock-row]').count()) === 0 || (await shown(target)) || (await openOptions(page, target))) return isWide(page) ? target : visible(target)
  const leave = page.getByRole('button', { name: /^Voltar a (?!os grupos)/ })
  const folders = page.locator('[data-dock-row] [data-folder-chip]:visible')
  if ((await leave.count()) > 0) await leave.click()
  for (let index = 0; index < (await folders.count()); index += 1) {
    await folders.nth(index).click()
    if ((await shown(target)) || (await openOptions(page, target))) return visible(target)
    await leave.click()
  }
  return target
}

/** Uma cor pelo código: no computador, o campo está no painel; na barra, atrás do botão da cor e de "Personalizada". */
export async function setColor(page: Page, label: string, color: string) {
  if (isWide(page)) return page.getByRole('textbox', { name: label, exact: true }).fill(color)
  await (await reveal(page.getByRole('radiogroup', { name: `${label}: cores prontas`, exact: true }).getByRole('radio').first())).waitFor()
  const custom = page.getByRole('button', { name: 'Personalizada', exact: true })
  if ((await custom.getAttribute('aria-expanded')) !== 'true') await custom.click()
  await page.getByRole('textbox', { name: 'Código da cor', exact: true }).fill(color)
}

/** Uma parte de um grupo com título próprio ("Cabeçalho e rodapé"): a região do painel, ou o conjunto que se abre na barra. */
export async function openSection(page: Page, name: string, title: string): Promise<Locator> {
  const group = await openPanel(page, name)
  if (isWide(page)) return group.getByRole('region', { name: title, exact: true })
  const leave = page.getByRole('button', { name: `Voltar a ${name}`, exact: true })
  if ((await leave.count()) > 0) await leave.click()
  await page.locator('[data-dock-row] [data-folder-chip]').and(page.getByRole('button', { name: title, exact: true })).click()
  return group
}
