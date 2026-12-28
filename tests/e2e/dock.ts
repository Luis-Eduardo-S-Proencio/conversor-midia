import { expect, type Locator, type Page } from '@playwright/test'

// Os grupos dos editores nas duas telas: no computador, o painel ao lado; no celular e no tablet, a barra de duas linhas
// (components/ui/dock.tsx), em que cada controle abre com um toque no botão dele.

export const isWide = (page: Page) => (page.viewportSize()?.width ?? 0) >= 1024

/** O grupo aberto: o painel do computador ou as duas linhas da barra. */
export const panel = (page: Page, name: string): Locator => (isWide(page) ? page.getByRole('tabpanel', { name, exact: true }) : page.locator('[data-dock-control], [data-dock-actions], [data-dock-row], [data-dock-hint]'))

const bar = (page: Page, name: string) => page.locator('[data-editor-bar]').and(page.getByRole('group', { name, exact: true }))

/** Confere que o grupo está aberto (e, no celular, que nada cobre a prévia). */
export async function expectPanel(page: Page, name: string) {
  await expect(isWide(page) ? panel(page, name) : bar(page, name)).toBeVisible()
  if (!isWide(page)) await expect(page.getByRole('dialog')).toHaveCount(0)
}

/** Volta aos grupos (no computador, o painel fica). */
export async function backToGroups(page: Page) {
  if (isWide(page)) return
  const back = page.getByRole('button', { name: /^Voltar (aos grupos|a .+)$/ })
  // Dentro de um conjunto (Cabeçalho e rodapé), o primeiro Voltar sai dele.
  while ((await back.count()) > 0) await back.click()
  await expect(page.getByRole('group', { name: 'Grupos de edição' })).toBeVisible()
}

export async function openPanel(page: Page, name: string): Promise<Locator> {
  if (isWide(page)) await page.getByRole('tab', { name, exact: true }).click()
  else {
    await expect(page.locator('[data-editor-bar]')).toBeVisible({ timeout: 30_000 })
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
