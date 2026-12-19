/**
 * Service worker do Moldaki: guarda no aparelho os arquivos do próprio site (nunca os da pessoa),
 * para o app abrir e funcionar sem internet. O aviso de versão nova e o "Atualizar app" ficam em `app/app-update.ts`.
 *
 * Arquivo autossuficiente (sem import): o build (scripts/service-worker-build.ts) só tira os tipos,
 * troca `__SW_MANIFEST__` pela lista de arquivos do build e grava `sw.js` na raiz do site.
 *
 * Ciclo de vida:
 * - install: guarda os arquivos do build (menos os motores pesados, baixados no primeiro uso) num cache com o nome da versão. Os de `/assets/` têm o
 *   hash no nome e nunca mudam: se já estiverem num cache anterior, são copiados de lá, sem baixar. Os motores pesados que a pessoa já
 *   usou e que continuam no build também são copiados: sem isso, depois de duas versões novas, seriam baixados de novo.
 * - activate: assume já (sem esperar fechar as abas). Mantém o cache da versão anterior, porque uma aba
 *   aberta com o código antigo ainda pode pedir pedaços dele (ferramentas carregadas sob demanda), que
 *   já não existem no servidor depois do deploy; os mais antigos são apagados.
 * - fetch: páginas abrem pelo index.html guardado (o app é de página única); arquivos vêm do cache e,
 *   se não estiverem lá, da rede. A versão nova vale a partir da próxima vez que o app abrir ou recarregar.
 */

declare const self: ServiceWorkerGlobalScope
declare const __SW_MANIFEST__: { version: string; urls: string[]; onDemand: string[] }

const MANIFEST = __SW_MANIFEST__
const PREFIX = 'media-tools-'
const CACHE = `${PREFIX}${MANIFEST.version}`
/** Fora do prefixo das versões: guarda qual versão estava ativa, para saber qual é a anterior. */
const META_CACHE = 'media-tools:meta'
const ACTIVE_KEY = '/__sw/active-cache'
/** Página que o servidor entrega em qualquer rota do app. */
const SHELL = '/'
/** O servidor pode variar a resposta por cabeçalho (ex.: Origin nas fontes); o arquivo é o mesmo. */
const MATCH: CacheQueryOptions = { ignoreVary: true }

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      await Promise.all(MANIFEST.urls.map((url) => store(cache, url)))
      await keepOnDemand(cache)
      await self.skipWaiting()
    })(),
  )
})

async function store(cache: Cache, url: string): Promise<void> {
  if (await cache.match(url, MATCH)) return
  const reused = url.startsWith('/assets/') ? await caches.match(url, MATCH) : undefined
  // Direto do servidor, sem o cache HTTP: um index.html guardado por ele poderia ser o da versão anterior,
  // e nem "revalidar" basta (um servidor que compara só a data, em segundos, responde "não mudou").
  const response = reused ?? (await fetch(url, { cache: 'reload' }))
  // Falhar a instalação é seguro: a versão anterior continua valendo e o navegador tenta de novo depois.
  if (!response.ok || response.redirected) throw new Error(`Não foi possível guardar ${url} (${response.status}).`)
  await cache.put(url, response)
}

/**
 * Os motores pesados deste build que já estão no cache de uma versão anterior (o nome tem o hash: é o mesmo arquivo)
 * passam para o da nova, sem baixar. Só dos caches das versões: o motor da transcrição também fica no cache dos
 * modelos, e copiá-lo de lá o guardaria duas vezes.
 */
async function keepOnDemand(cache: Cache): Promise<void> {
  const older = await Promise.all((await caches.keys()).filter((name) => name.startsWith(PREFIX) && name !== CACHE).map((name) => caches.open(name)))
  for (const url of MANIFEST.onDemand) {
    if (await cache.match(url, MATCH)) continue
    for (const old of older) {
      const found = await old.match(url, MATCH)
      if (!found) continue
      await cache.put(url, found)
      break
    }
  }
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const meta = await caches.open(META_CACHE)
      const previous = await (await meta.match(ACTIVE_KEY))?.text()
      const keep = new Set([CACHE, previous])
      const names = await caches.keys()
      await Promise.all(names.filter((name) => name.startsWith(PREFIX) && !keep.has(name)).map((name) => caches.delete(name)))
      await meta.put(ACTIVE_KEY, new Response(CACHE))
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  event.respondWith(request.mode === 'navigate' ? page(request, url) : file(request, event))
})

/** Arquivo do site aberto direto (ex.: a licença em texto) ou, para as rotas do app, o index.html. */
async function page(request: Request, url: URL): Promise<Response> {
  const cache = await caches.open(CACHE)
  const cached = (await cache.match(url.pathname, MATCH)) ?? (await cache.match(SHELL, MATCH))
  return cached ?? fetch(request)
}

/**
 * Primeiro a versão atual; depois a anterior (abas com o código antigo); por último, a rede. Os de `/assets/` que
 * ficam fora da instalação (motores pesados) são guardados no primeiro uso: daí em diante, funcionam sem internet.
 */
async function file(request: Request, event: FetchEvent): Promise<Response> {
  // Pedido que diz "não guardar" (o download do modelo de transcrição, que vai para um cache próprio) segue direto
  // para a rede: guardado aqui também, o motor de 14 MB ficaria duas vezes no aparelho.
  if (request.cache === 'no-store') return fetch(request)
  const cache = await caches.open(CACHE)
  const current = await cache.match(request, MATCH)
  if (current) return current
  const response = (await caches.match(request, MATCH)) ?? (await fetch(request))
  const asset = new URL(request.url).pathname.startsWith('/assets/')
  // Pedido de um pedaço (Range) responde 206: não é o arquivo inteiro. Um HTML no lugar é a página do app que um
  // servidor devolve para um arquivo que não existe mais (aba com o código de antes de uma versão nova): não se guarda.
  const page = response.headers.get('content-type')?.startsWith('text/html') ?? false
  if (asset && response.status === 200 && !response.redirected && !page) event.waitUntil(cache.put(request, response.clone()))
  return response
}
