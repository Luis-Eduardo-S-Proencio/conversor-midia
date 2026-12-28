import { useRouteError } from 'react-router'
import { LoadError } from '../app/load-error'
import { Logo } from '../components/brand/Logo'
import { PageHeader } from '../components/layout/PageHeader'
import { Button } from '../components/ui/Button'
import { buttonClasses } from '../components/ui/button-classes'

/** Erro inesperado de renderização. Fica fora do shell, que pode ser a causa do erro. */
export function ErrorPage() {
  const error = useRouteError()
  // Detalhes técnicos só no console de desenvolvimento.
  if (import.meta.env.DEV) console.error(error)

  const loading = error instanceof LoadError
  const title = loading ? 'Não foi possível carregar' : 'Ocorreu um erro'

  return (
    <main className="mx-auto grid min-h-dvh max-w-xl content-center justify-items-start gap-6 px-4 py-16">
      <title>{`${title} · Moldak`}</title>
      <Logo />
      <PageHeader
        title={title}
        description={
          loading
            ? 'Esta ferramenta não terminou de carregar. Verifique a conexão com a internet e recarregue a página.'
            : 'A página encontrou um erro inesperado. Recarregue a página para tentar novamente. Nenhum arquivo seu foi enviado.'
        }
      />
      <div className="flex flex-wrap gap-3">
        <Button variant="primary" onClick={() => window.location.reload()}>
          Recarregar a página
        </Button>
        {/* Link comum: o estado do roteador pode ser justamente o que falhou. */}
        <a href="/" className={buttonClasses()}>
          Ir para o início
        </a>
      </div>
    </main>
  )
}
