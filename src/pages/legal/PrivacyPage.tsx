import { TransitionLink } from '../../components/layout/TransitionLink'
import { ContactLink, LEGAL_LINK, PRIVACY_UPDATED, LegalDocument, LegalList, Strong, type LegalSection } from './LegalDocument'

const SECTIONS: readonly LegalSection[] = [
  {
    id: 'resumo',
    title: 'Resumo',
    content: (
      <LegalList>
        <li>
          Seus arquivos são processados <Strong>no seu aparelho</Strong> e nunca são enviados para nós.
        </li>
        <li>Não pedimos cadastro, nome, e-mail ou telefone.</li>
        <li>Não usamos cookies, anúncios, rastreadores nem ferramentas de análise de visitas.</li>
        <li>A empresa que hospeda o site registra dados técnicos de acesso, como qualquer site na internet.</li>
      </LegalList>
    ),
  },
  {
    id: 'arquivos',
    title: 'Seus arquivos',
    content: (
      <>
        <p>
          As imagens, os vídeos, os sons e os documentos que você abre são lidos e processados pelo próprio navegador, no seu aparelho.
          Eles <Strong>não são enviados</Strong> a nenhum servidor, não passam por nós e não são vistos por
          ninguém.
        </p>
        <p>
          Os arquivos ficam só na memória da página enquanto você usa a ferramenta e somem quando você fecha a
          página, troca de arquivo ou sai da ferramenta.
        </p>
        <p>
          A única exceção é o <Strong>rascunho do Editar imagem</Strong>: enquanto você edita, as fotos abertas e o que você
          fez nelas ficam guardados no navegador, só neste aparelho, para a edição não se perder quando o celular fecha a página
          em segundo plano. O rascunho não é enviado a ninguém e é apagado quando você sai do editor ou o descarta; se você
          não voltar, é apagado na primeira vez que o site for aberto neste navegador depois de 3 dias. Também é possível apagá-lo a
          qualquer momento em <TransitionLink to="/sobre" className={LEGAL_LINK}>
            Sobre
          </TransitionLink>, no botão Apagar rascunho e histórico. Em um aparelho usado por outras pessoas, saia do editor ao terminar.
        </p>
        <p>
          Fotos e vídeos refeitos pelas ferramentas saem sem os metadados do original, como data, modelo do aparelho e
          localização (GPS), o que evita que essas informações sigam junto quando você compartilha o arquivo. Quando a ferramenta entrega o próprio original, sem alterações (por
          exemplo, porque comprimir não o deixaria menor), esses dados continuam nele. Nos PDFs, os dados do documento (autor, título,
          datas) também continuam.
        </p>
        <p>
          A ferramenta Gravar áudio usa o microfone só quando você pede para gravar e o navegador tem a sua permissão. A
          gravação fica na memória da página, como os outros arquivos, e não é enviada. As senhas que você digita para
          proteger ou desbloquear um PDF também são usadas só no seu aparelho e não são guardadas.
        </p>
        <p>
          A ferramenta Transcrever áudio também trabalha só no seu aparelho: a gravação é ouvida por modelos de
          reconhecimento de fala que rodam no próprio navegador (inclusive os que separam quem fala, quando você pede), e{' '}
          <Strong>nem o áudio nem o texto são enviados</Strong> a nenhum servidor. Na primeira vez, o navegador baixa esses
          modelos do próprio Moldak, só depois de você confirmar, e os guarda para as próximas vezes (veja Cookies e
          armazenamento). O mesmo vale para o Remover fundo e para o Melhorar imagem, quando amplia com inteligência
          artificial: o modelo roda no navegador, e <Strong>a foto não é enviada</Strong>.
        </p>
      </>
    ),
  },
  {
    id: 'nao-coletamos',
    title: 'O que não coletamos',
    content: (
      <>
        <p>O Moldak não coleta nem guarda:</p>
        <LegalList>
          <li>o conteúdo, o nome ou as informações dos seus arquivos;</li>
          <li>dados de cadastro, como nome, e-mail, telefone ou documento;</li>
          <li>dados de pagamento, porque o serviço é gratuito;</li>
          <li>sua localização, seus contatos, imagens da câmera ou sons do microfone;</li>
          <li>histórico do que você faz com os seus arquivos.</li>
        </LegalList>
      </>
    ),
  },
  {
    id: 'hospedagem',
    title: 'Dados técnicos da hospedagem',
    content: (
      <>
        <p>
          O site é hospedado pela Vercel Inc., nos Estados Unidos. Como em qualquer site, ao abrir uma página o seu
          navegador pede os arquivos do site aos servidores dela, que registram dados técnicos da conexão:
        </p>
        <LegalList>
          <li>endereço IP, data e hora do acesso;</li>
          <li>página pedida e tipo de navegador e de sistema;</li>
          <li>região aproximada, deduzida do endereço IP.</li>
        </LegalList>
        <p>
          Esses registros servem para entregar o site, proteger contra ataques e corrigir falhas, com base no
          legítimo interesse (art. 7º, IX, da LGPD) e no Marco Civil da Internet. Eles são guardados por tempo
          limitado, conforme a{' '}
          <a href="https://vercel.com/legal/privacy-policy" rel="noopener noreferrer" className={LEGAL_LINK}>
            política de privacidade da Vercel
          </a>
          , e não são usados para identificar você, montar perfil ou fazer publicidade. Como a Vercel fica fora do
          Brasil, esses dados podem ser tratados no exterior, com as garantias previstas na LGPD (art. 33).
        </p>
      </>
    ),
  },
  {
    id: 'cookies',
    title: 'Cookies e armazenamento',
    content: (
      <>
        <p>
          O Moldak <Strong>não usa cookies</Strong>. No armazenamento do navegador ficam só as informações abaixo,
          que não saem do seu aparelho:
        </p>
        <LegalList>
          <li>a lista das ferramentas que você abriu e quantas vezes, para mostrá-las no Início e na pesquisa, até você apagá-la;</li>
          <li>o tema que você escolheu, claro ou escuro;</li>
          <li>até você fechar a aba, as opções escolhidas nos editores, como formato e qualidade;</li>
          <li>o rascunho do Editar imagem, com as fotos da edição em andamento (veja Seus arquivos).</li>
        </LegalList>
        <p>
          Para o site abrir mais rápido, o navegador guarda também uma cópia dos arquivos do próprio
          site (código, fontes, ícones e os recursos das ferramentas que você usa), <Strong>nunca</Strong> as suas fotos,
          vídeos, sons e documentos.
        </p>
        <p>
          Os modelos de inteligência artificial são baixados do próprio site só depois da sua confirmação e ficam
          guardados para não serem baixados de novo. Eles não contêm nada seu:
        </p>
        <LegalList>
          <li>
            Transcrever áudio: cerca de 92 MB; mais cerca de 8 MB se você pedir para separar quem fala, e mais cerca de
            240 MB na precisão alta, que já vem escolhida nos computadores;
          </li>
          <li>Remover fundo com inteligência artificial: cerca de 44 MB;</li>
          <li>Melhorar imagem, para ampliar com inteligência artificial: cerca de 5 MB;</li>
          <li>o motor que executa os modelos, cerca de 14 MB, baixado uma vez só para todos eles;</li>
          <li>
            em computadores com placa de vídeo compatível, o Melhorar imagem usa outro motor, mais rápido, de cerca de
            26 MB.
          </li>
        </LegalList>
        <p>Os nomes e palavras que você escrever para ajudar a transcrição não são guardados.</p>
        <p>
          Tudo isso some se você apagar os dados do site nas configurações do navegador. Para apagar só o rascunho e a lista de
          ferramentas, use o botão Apagar rascunho e histórico, em <TransitionLink to="/sobre" className={LEGAL_LINK}>
            Sobre
          </TransitionLink>. As fontes, os ícones e todo o
          código vêm do próprio site, sem serviços de terceiros que possam rastrear a sua visita. Se você instalar o
          app, o sistema também guarda o atalho, como faz com qualquer app.
        </p>
      </>
    ),
  },
  {
    id: 'compartilhamento',
    title: 'Compartilhamento de dados',
    content: (
      <>
        <p>Não vendemos, alugamos nem compartilhamos dados pessoais, até porque não os coletamos.</p>
        <p>
          O botão Compartilhar usa a janela de compartilhar do seu próprio aparelho: o arquivo vai direto para o
          app que você escolher, sem passar por nós. A partir daí, vale a política de privacidade desse app.
        </p>
        <p>
          Algumas páginas têm links para sites de terceiros, como o GOV.BR e os endereços do código-fonte das bibliotecas. Eles só
          são abertos se você tocar neles e seguem as próprias políticas de privacidade.
        </p>
        <p>
          Os registros técnicos da hospedagem só seriam entregues a uma autoridade mediante ordem judicial ou
          exigência legal.
        </p>
      </>
    ),
  },
  {
    id: 'seguranca',
    title: 'Segurança',
    content: (
      <p>
        O site só abre por conexão segura (HTTPS) e usa regras de segurança do navegador que impedem que a página
        carregue código de outros endereços ou envie dados para fora. Como os seus arquivos não saem do aparelho,
        eles não ficam expostos a vazamentos em servidores. Nenhum sistema é totalmente invulnerável; mantenha o
        navegador e o aparelho atualizados.
      </p>
    ),
  },
  {
    id: 'direitos',
    title: 'Seus direitos pela LGPD',
    content: (
      <>
        <p>A Lei Geral de Proteção de Dados (Lei 13.709/2018, art. 18) garante a você o direito de:</p>
        <LegalList>
          <li>confirmar se tratamos dados seus e ter acesso a eles;</li>
          <li>corrigir dados incompletos, inexatos ou desatualizados;</li>
          <li>pedir a anonimização, o bloqueio ou a eliminação de dados desnecessários;</li>
          <li>saber com quem os dados foram compartilhados;</li>
          <li>se opor a um tratamento e revogar um consentimento;</li>
          <li>reclamar à Autoridade Nacional de Proteção de Dados (ANPD).</li>
        </LegalList>
        <p>
          Para exercer qualquer um deles, escreva para o contato abaixo. Como não guardamos dados que identifiquem
          você, na maior parte dos casos não haverá dado nenhum a mostrar ou apagar, mas responderemos em até 15
          dias.
        </p>
      </>
    ),
  },
  {
    id: 'criancas',
    title: 'Crianças e adolescentes',
    content: (
      <p>
        O Moldak não coleta dados de ninguém, inclusive de crianças e adolescentes. Ainda assim, o uso por
        menores de idade deve ter o acompanhamento dos pais ou responsáveis.
      </p>
    ),
  },
  {
    id: 'mudancas',
    title: 'Mudanças nesta política',
    content: (
      <p>
        Se o Moldak passar a tratar dados de outra forma, esta política será atualizada antes, com a nova
        data no topo da página. Mudanças importantes, como passar a coletar algum dado, serão avisadas no próprio
        site. Veja também os{' '}
        <TransitionLink to="/termos" className={LEGAL_LINK}>
          Termos de uso
        </TransitionLink>
        .
      </p>
    ),
  },
  {
    id: 'contato',
    title: 'Responsável e contato',
    content: (
      <>
        <p>
          O responsável pelo Moldak e controlador dos dados descritos aqui, nos termos da LGPD, é{' '}
          <Strong>Luis Eduardo Silverio Proencio</Strong>, que também atua como encarregado pelo tratamento de
          dados (art. 41).
        </p>
        <p>
          Para falar sobre privacidade, proteção de dados ou para exercer os seus direitos, escreva para{' '}
          <ContactLink /> ou ligue para{' '}
          <a href="tel:+5542999691116" className={LEGAL_LINK}>
            (42) 99969-1116
          </a>
          .
        </p>
      </>
    ),
  },
]

/** Política de privacidade do Moldak (/privacidade), ligada pelo rodapé do menu (☰). */
export function PrivacyPage() {
  return (
    <LegalDocument
      title="Política de privacidade"
      updated={PRIVACY_UPDATED}
      summary={
        <p>
          Como o Moldak trata as suas informações. Em resumo: seus arquivos nunca saem do seu aparelho, não
          pedimos cadastro e não usamos cookies nem rastreadores.
        </p>
      }
      sections={SECTIONS}
    />
  )
}
