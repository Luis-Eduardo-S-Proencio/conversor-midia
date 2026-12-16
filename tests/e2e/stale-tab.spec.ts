import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { fixture } from './image-tool.ts'
import { action, chooseFiles, openTool } from './kit-tool.ts'

// Aba aberta antes de uma versão nova do site: o código antigo pede o Worker pelo nome antigo, que o servidor já não
// tem (a Vercel devolvia a página do app no lugar). A ferramenta não abre, e a pessoa precisa saber o motivo certo,
// não "faltou memória, tente um arquivo menor" (visto em 08/12/2026 com uma foto de 1 MB no Imagens para PDF).

test.skip(({ viewport }) => viewport?.width !== 1280, 'não depende da largura')

const APP_PAGE = '<!doctype html><html><head><script type="module" crossorigin src="/assets/index-NOVO.js"></script></head><body></body></html>'

/** O Worker do PDF, pedido pelo nome antigo: o servidor responde com a página do app. */
async function workerGone(context: BrowserContext) {
  await context.route('**/assets/pdf.worker-*.js', (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: APP_PAGE }))
}

async function convert(page: Page) {
  await openTool(page, '/documentos/converter?de=imagens', 'Converter PDF')
  await chooseFiles(page, [fixture('foto.jpg')])
  await action(page, 'Criar PDF').click()
}

const failure = (page: Page) => page.getByRole('alert').filter({ hasText: 'Não foi possível concluir' })

test('o site mudou de versão: pede para recarregar a página', async ({ page, context }) => {
  await workerGone(context)
  await context.route(
    (url) => url.pathname === '/',
    (route) => (route.request().resourceType() === 'fetch' ? route.fulfill({ status: 200, contentType: 'text/html', body: APP_PAGE }) : route.fallback()),
  )
  await convert(page)
  await expect(failure(page)).toContainText('O Media Tools foi atualizado enquanto esta página estava aberta. Recarregue a página para continuar.')
})

test('sem internet: a ferramenta não abre, e a mensagem diz isso', async ({ page, context }) => {
  await context.route('**/assets/pdf.worker-*.js', (route) => route.abort('internetdisconnected'))
  await context.route(
    (url) => url.pathname === '/',
    (route) => (route.request().resourceType() === 'fetch' ? route.abort('internetdisconnected') : route.fallback()),
  )
  await convert(page)
  await expect(failure(page)).toContainText('Não foi possível abrir esta ferramenta. Verifique a conexão com a internet e tente novamente.')
})

test('mesma versão: o Worker que cai continua com a mensagem de memória', async ({ page, context }) => {
  await workerGone(context)
  await convert(page)
  await expect(failure(page)).toContainText('possivelmente por falta de memória')
})
