import { NotFoundArt } from '../components/brand/NotFoundArt'
import { Container } from '../components/layout/Container'
import { TransitionLink } from '../components/layout/TransitionLink'
import { buttonClasses } from '../components/ui/button-classes'

/** Endereço que não existe: o "404" com o símbolo da marca e o caminho para o início, no centro da tela, sem barra no alto. */
export function NotFoundPage() {
  return (
    <>
      <title>Página não encontrada · Moldak</title>
      {/* O servidor já responde 404; guardada pelo service worker, a página vem com 200, e isto a mantém fora dos buscadores. */}
      <meta name="robots" content="noindex" />
      <Container className="grid min-h-dvh place-items-center py-10">
        <div className="grid w-full justify-items-center text-center">
          <NotFoundArt className="w-full max-w-72 md:max-w-104" />
          <h1 className="mt-6 text-title text-fg md:mt-8">Este endereço não existe</h1>
          <p className="mt-2 max-w-sm text-body text-fg-muted md:max-w-none">Ele pode ter mudado ou ter sido digitado incorretamente.</p>
          <TransitionLink to="/" direction="back" className={buttonClasses({ variant: 'primary', className: 'mt-6' })}>
            Ir para o início
          </TransitionLink>
        </div>
      </Container>
    </>
  )
}
