import { TransitionLink } from '../../components/layout/TransitionLink'
import { ContactLink, LEGAL_LINK, TERMS_UPDATED, LegalDocument, LegalList, Strong, type LegalSection } from './LegalDocument'

const SECTIONS: readonly LegalSection[] = [
  {
    id: 'aceitacao',
    title: 'Aceitação dos termos',
    content: (
      <>
        <p>
          Estes Termos de uso regem o acesso e o uso do Moldak, disponível neste site e na versão instalada
          como app. Ao usar o Moldak, você declara que leu, entendeu e concorda com estes termos e com a{' '}
          <TransitionLink to="/privacidade" className={LEGAL_LINK}>
            Política de privacidade
          </TransitionLink>
          , que faz parte deles.
        </p>
        <p>Se não concordar com alguma condição, não use o serviço.</p>
      </>
    ),
  },
  {
    id: 'o-servico',
    title: 'O que é o Moldak',
    content: (
      <>
        <p>
          O Moldak é um conjunto gratuito de ferramentas para converter, comprimir, editar e organizar imagens,
          vídeos, PDFs, documentos e áudios, com utilitários para o dia a dia. Não exige cadastro, conta ou pagamento.
        </p>
        <p>
          Todo o processamento é feito <Strong>no seu próprio aparelho</Strong>, pelo navegador. O Moldak não
          tem servidores que recebam, guardem ou vejam os seus arquivos.
        </p>
      </>
    ),
  },
  {
    id: 'seus-arquivos',
    title: 'Seus arquivos',
    content: (
      <>
        <p>
          Os arquivos que você abre <Strong>não são enviados pela internet</Strong>. Eles ficam na memória do
          navegador enquanto a página está aberta e são descartados quando você fecha a página, troca de arquivo ou
          sai da ferramenta. A única exceção é o rascunho do Editar imagem, que fica guardado no seu navegador, só no seu aparelho,
          como explica a{' '}
          <TransitionLink to="/privacidade" className={LEGAL_LINK}>
            Política de privacidade
          </TransitionLink>
          .
        </p>
        <p>
          Como nós não guardamos nada, não há como recuperar um arquivo depois que a página é fechada. Guarde
          sempre uma cópia do original e baixe o resultado antes de sair.
        </p>
      </>
    ),
  },
  {
    id: 'uso-permitido',
    title: 'Uso permitido e proibido',
    content: (
      <>
        <p>Você pode usar o Moldak para fins pessoais ou profissionais, desde que de forma lícita. É proibido usá-lo para:</p>
        <LegalList>
          <li>processar conteúdo ilegal, como material de abuso sexual infantil, ou que viole direitos de terceiros;</li>
          <li>violar direitos autorais, marcas, imagem, voz ou privacidade de outras pessoas, inclusive ao gravar ou transcrever conversas;</li>
          <li>remover a proteção de um PDF sem ter autorização para isso;</li>
          <li>falsificar documentos ou assinaturas;</li>
          <li>criar conteúdo para fraude, difamação, assédio ou para enganar alguém;</li>
          <li>tentar invadir, sobrecarregar, copiar em massa ou atrapalhar o funcionamento do site;</li>
          <li>apresentar o Moldak ou partes dele como se fossem seus, ou revendê-lo.</li>
        </LegalList>
        <p>
          Como o processamento acontece no seu aparelho, nós não vemos nem controlamos o que você faz com a
          ferramenta. Por isso, <Strong>você é o único responsável</Strong> pelo conteúdo que processa e pelo uso
          que faz dos resultados.
        </p>
      </>
    ),
  },
  {
    id: 'direitos-conteudo',
    title: 'Direitos sobre o seu conteúdo',
    content: (
      <>
        <p>
          Os arquivos e os resultados continuam <Strong>sendo seus</Strong>. O Moldak não adquire nenhum
          direito sobre eles e não coloca marca d'água.
        </p>
        <p>
          Ao usar a ferramenta, você declara ter o direito de usar e modificar o conteúdo que processa, seja por
          ser o autor, seja por ter autorização de quem é.
        </p>
      </>
    ),
  },
  {
    id: 'resultados',
    title: 'Resultados, qualidade e metadados',
    content: (
      <>
        <p>
          Converter e comprimir pode reduzir a qualidade, e o resultado depende do arquivo, das opções escolhidas e
          dos recursos do seu navegador e do aparelho. Confira sempre o resultado antes de usá-lo; o Moldak
          mostra como ficou antes de você baixar.
        </p>
        <LegalList>
          <li>
            Os resultados saem <Strong>sem os metadados</Strong> do original (data, aparelho e localização), para
            proteger a sua privacidade. Se você precisa deles, guarde o original. Quando a ferramenta entrega o próprio original,
            sem alterações, os metadados continuam nele, como nos dados dos PDFs (autor, título e datas).
          </li>
          <li>
            A ferramenta Inserir imagem de assinatura coloca no PDF <Strong>apenas uma imagem</Strong>. Ela não é uma assinatura
            eletrônica do GOV.BR nem uma assinatura com certificado digital ICP-Brasil, e a aceitação do documento depende de quem o recebe.
          </li>
          <li>
            Alterar, converter, organizar ou comprimir um PDF que já tem assinatura digital faz com que ela deixe de valer no arquivo
            gerado. Guarde o original assinado.
          </li>
          <li>
            Os limites de impressão, cópia e edição de um PDF dependem de o programa que o abre respeitá-los: só a senha para abrir
            protege o conteúdo.
          </li>
          <li>
            O código de barras gerado é um desenho: o Moldak não emite, não registra e não licencia números de produto (GTIN), o que
            cabe à GS1 Brasil.
          </li>
          <li>Alguns formatos e recursos podem não estar disponíveis em todos os navegadores; quando for o caso, a tela avisa.</li>
          <li>
            O Moldak não limita o tamanho nem a quantidade dos arquivos: quem decide até onde vai é a memória do
            seu aparelho. Arquivos muito grandes demoram mais e, se a memória acabar, o navegador pode recarregar a
            página e o trabalho em andamento se perde.
          </li>
        </LegalList>
      </>
    ),
  },
  {
    id: 'disponibilidade',
    title: 'Gratuidade e disponibilidade',
    content: (
      <>
        <p>
          O Moldak é oferecido de graça, <Strong>no estado em que se encontra</Strong>. Fazemos o possível
          para que funcione bem, mas não garantimos que esteja sempre disponível, sem erros ou que atenda a uma
          necessidade específica.
        </p>
        <p>
          Podemos mudar, suspender ou encerrar ferramentas, ou o serviço inteiro, a qualquer momento e sem aviso
          prévio. Como o serviço é gratuito e não guarda os seus arquivos em servidores, isso não gera direito a indenização.
        </p>
      </>
    ),
  },
  {
    id: 'responsabilidade',
    title: 'Limitação de responsabilidade',
    content: (
      <>
        <p>Na máxima extensão permitida pela lei brasileira, o Moldak e o seu responsável não respondem por:</p>
        <LegalList>
          <li>perda de arquivos, de dados ou de trabalho, inclusive por falta de cópia do original;</li>
          <li>danos causados pelo uso dos resultados, pela perda de qualidade ou por um resultado diferente do esperado;</li>
          <li>falhas do seu aparelho, do navegador, da conexão ou de serviços de terceiros;</li>
          <li>uso indevido da ferramenta, inclusive o que viole estes termos ou direitos de outras pessoas;</li>
          <li>lucros cessantes ou danos indiretos de qualquer natureza.</li>
        </LegalList>
        <p>
          Nada nestes termos afasta direitos que a lei garante e que não podem ser renunciados, inclusive os do
          Código de Defesa do Consumidor, quando aplicável.
        </p>
      </>
    ),
  },
  {
    id: 'terceiros',
    title: 'Software de terceiros',
    content: (
      <>
        <p>
          O Moldak usa bibliotecas de código aberto, cada uma sob a sua própria licença. Os avisos, os textos dessas licenças e o
          caminho do código-fonte estão em{' '}
          <TransitionLink to="/sobre/licencas" className={LEGAL_LINK}>
            Licenças de código aberto
          </TransitionLink>
          .
        </p>
        <p>
          Nada nestes termos limita os direitos que essas licenças dão a você. Em especial, você pode modificar as bibliotecas sob a
          licença LGPL, usar o Moldak com a sua versão delas e fazer engenharia reversa para depurar essas modificações.
        </p>
      </>
    ),
  },
  {
    id: 'propriedade',
    title: 'Propriedade intelectual',
    content: (
      <p>
        O nome Moldak, o logotipo, o visual e o código do site pertencem ao seu responsável e são protegidos
        pela lei de direitos autorais e de propriedade industrial, ressalvadas as bibliotecas de terceiros, que
        seguem as próprias licenças. Usar a ferramenta não dá a você nenhum direito sobre essas marcas e
        criações.
      </p>
    ),
  },
  {
    id: 'mudancas',
    title: 'Mudanças nestes termos',
    content: (
      <p>
        Estes termos podem ser atualizados para acompanhar mudanças no serviço ou na lei. A data da última
        atualização fica no topo desta página. Se você continuar usando o Moldak depois de uma mudança,
        estará de acordo com a nova versão.
      </p>
    ),
  },
  {
    id: 'lei',
    title: 'Lei aplicável e foro',
    content: (
      <p>
        Estes termos seguem as leis da República Federativa do Brasil, em especial o Marco Civil da Internet (Lei
        12.965/2014), a Lei Geral de Proteção de Dados (Lei 13.709/2018) e, quando aplicável, o Código de Defesa
        do Consumidor (Lei 8.078/1990). Qualquer conflito será resolvido no foro do domicílio do usuário, como
        garante a lei ao consumidor. Se uma cláusula for considerada inválida, as demais continuam valendo.
      </p>
    ),
  },
  {
    id: 'contato',
    title: 'Contato',
    content: (
      <p>
        Dúvidas, sugestões ou avisos sobre estes termos, inclusive sobre conteúdo que viole direitos: escreva para{' '}
        <ContactLink />.
      </p>
    ),
  },
]

/** Termos de uso do Moldak (/termos), ligados pelo rodapé do menu (☰). */
export function TermsPage() {
  return (
    <LegalDocument
      title="Termos de uso"
      updated={TERMS_UPDATED}
      summary={
        <p>
          As regras para usar o Moldak. Em resumo: é gratuito, seus arquivos são processados no seu aparelho
          e nunca enviados para nós, e você é responsável pelo que faz com eles.
        </p>
      }
      sections={SECTIONS}
    />
  )
}
