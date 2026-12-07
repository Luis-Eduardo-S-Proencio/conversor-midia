import { createBrowserRouter } from 'react-router'
import { AppShell } from '../components/layout/AppShell'
import type { RouteHandle } from '../components/layout/route-handle'
import { CategoryPage } from '../pages/CategoryPage'
import { ErrorPage } from '../pages/ErrorPage'
import { HomePage } from '../pages/HomePage'
import { NotFoundPage } from '../pages/NotFoundPage'
import { RouteLoading } from '../pages/RouteLoading'
import { CATEGORIES } from './tool-catalog'
import { toolRoutes } from './tool-routes'

// Como o shell trata cada tela (ver route-handle.ts). Sem handle, a tela é uma página interna comum.
const ROOT = { layout: 'root' } satisfies RouteHandle
const TOOL = { layout: 'tool' } satisfies RouteHandle
const EDITOR = { layout: 'editor' } satisfies RouteHandle

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppShell />,
    errorElement: <ErrorPage />,
    HydrateFallback: RouteLoading,
    children: [
      { index: true, handle: ROOT, element: <HomePage /> },
      ...CATEGORIES.map((category) => ({ path: category.to.slice(1), handle: ROOT, element: <CategoryPage key={category.id} category={category.id} /> })),
      ...toolRoutes,
      {
        // Sob demanda: a página lista formatos e limites lidos do núcleo, que de outro modo
        // entrariam no pacote inicial junto com o código das ferramentas de onde eles vêm.
        path: 'sobre',
        lazy: async () => {
          const { AboutPage } = await import('../pages/AboutPage')
          return { Component: AboutPage }
        },
      },
      {
        // Licenças de código aberto: fora do Sobre, ligada pelos Termos de uso.
        path: 'sobre/licencas',
        lazy: async () => {
          const { LicensesPage } = await import('../pages/LicensesPage')
          return { Component: LicensesPage }
        },
      },
      {
        // Documentos legais, ligados pelo rodapé do menu (☰).
        path: 'termos',
        lazy: async () => {
          const { TermsPage } = await import('../pages/legal/TermsPage')
          return { Component: TermsPage }
        },
      },
      {
        path: 'privacidade',
        lazy: async () => {
          const { PrivacyPage } = await import('../pages/legal/PrivacyPage')
          return { Component: PrivacyPage }
        },
      },
      {
        // Vitrine de tokens e componentes: publicada, mas fora da navegação (e sem indexação).
        path: '_design',
        handle: TOOL,
        lazy: async () => {
          const { DesignPage } = await import('../pages/DesignPage')
          return { Component: DesignPage }
        },
      },
      {
        // O casco dos editores com um conteúdo de exemplo, na vitrine.
        path: '_design/editor',
        handle: EDITOR,
        lazy: async () => {
          const { EditorDemoPage } = await import('../pages/EditorDemoPage')
          return { Component: EditorDemoPage }
        },
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])
