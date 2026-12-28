import type { Locator, Page } from '@playwright/test'

/** Um dedo de verdade (eventos de toque do Chromium): o navegador decide sozinho se é rolagem ou arraste, como no celular. */
export async function swipe(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, steps = 12) {
  const session = await page.context().newCDPSession(page)
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] })
  for (let step = 1; step <= steps; step += 1) {
    const share = step / steps
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share }] })
    await page.waitForTimeout(12)
  }
  // O dedo para antes de soltar, como quem põe algo no lugar: solto em movimento, o navegador ignora o toque seguinte.
  await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [to] })
  await page.waitForTimeout(120)
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await session.detach()
}

export async function centerOf(target: Locator, dx = 0.5, dy = 0.5) {
  const box = await target.boundingBox()
  if (!box) throw new Error('fora da tela')
  return { x: box.x + box.width * dx, y: box.y + box.height * dy }
}
