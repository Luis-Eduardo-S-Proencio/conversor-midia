import { Compass } from 'lucide-react'
import { Link } from 'react-router'
import { Container } from '../components/layout/Container'
import { ToolSearch } from '../components/tool/ToolSearch'
import { EmptyState } from '../components/ui/EmptyState'
import { buttonClasses } from '../components/ui/button-classes'
import { TopAppBar } from '../components/layout/TopAppBar'

/** Endereço que não existe: o estado vazio comum (ícone, título, o que fazer), a pesquisa e o caminho de volta. */
export function NotFoundPage() {
  return (
    <>
      <title>Página não encontrada · Moldak</title>
      {/* O servidor já responde 404; guardada pelo service worker, a página vem com 200, e isto a mantém fora dos buscadores. */}
      <meta name="robots" content="noindex" />
      <TopAppBar title="Página não encontrada" backTo="/" />
      <Container className="pt-6 pb-16 md:pt-14">
        <div className="mx-auto grid max-w-md gap-4">
          <EmptyState
            icon={Compass}
            title="Este endereço não existe"
            description="Ele pode ter mudado ou estar escrito errado. Procure a ferramenta pelo nome ou volte para o início."
            action={
              <Link to="/" className={buttonClasses({ variant: 'primary' })}>
                Ir para o início
              </Link>
            }
          />
          <ToolSearch />
        </div>
      </Container>
    </>
  )
}
