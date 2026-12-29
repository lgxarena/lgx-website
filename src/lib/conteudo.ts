/**
 * Leitura do conteúdo do site, já ordenado. As páginas usam estas funções em vez de
 * chamar `getCollection` direto, para a ordem e os filtros ficarem num lugar só.
 */
import { getCollection, getEntry, type CollectionEntry } from 'astro:content'

import { dataDoConteudo, dataEmSaoPaulo } from './dataEmSaoPaulo'

export type Sala = CollectionEntry<'salas'>
export type Plano = CollectionEntry<'planos'>
export type SalaId = keyof Plano['data']['precos']

const porOrdem = <T extends { data: { ordem: number } }>(primeiro: T, segundo: T) =>
  primeiro.data.ordem - segundo.data.ordem

export async function getSite() {
  const site = await getEntry('site', 'geral')
  if (!site) throw new Error('Falta o arquivo src/content/site/geral.yaml')
  return site.data
}

export async function getSalas() {
  return (await getCollection('salas')).sort(porOrdem)
}

export async function getPlanos(tipo?: Plano['data']['tipo']) {
  const planos = (await getCollection('planos')).sort(porOrdem)
  return tipo ? planos.filter((plano) => plano.data.tipo === tipo) : planos
}

export async function getHorarios() {
  return (await getCollection('horarios')).sort(porOrdem)
}

/**
 * Jogos na ordem arrastada no painel (`ordem-jogos/lista.yaml`). Os que não estão na lista vão
 * para o fim: populares primeiro, depois em ordem alfabética.
 */
export async function getJogos() {
  const [jogos, lista] = await Promise.all([
    getCollection('jogos'),
    getEntry('ordemDosJogos', 'lista'),
  ])
  const ordem = lista?.data.jogos ?? []
  const posicao = (id: string) => {
    const indice = ordem.indexOf(id)
    return indice === -1 ? ordem.length : indice
  }
  return jogos.sort(
    (primeiro, segundo) =>
      posicao(primeiro.id) - posicao(segundo.id) ||
      Number(segundo.data.popular) - Number(primeiro.data.popular) ||
      primeiro.data.nome.localeCompare(segundo.data.nome, 'pt-BR')
  )
}

/**
 * Avaliações do carrossel, mais recentes primeiro: as marcadas como destaque no painel. Se
 * nenhuma estiver marcada, as 8 mais recentes de 5 estrelas com texto de pelo menos 80 letras e
 * sem pergunta (quem pergunta algo no Google não está recomendando),
 * para o carrossel funcionar sozinho com o que a busca automática traz do Google.
 */
export async function getAvaliacoesEmDestaque() {
  const avaliacoes = (await getCollection('avaliacoes')).sort(
    (primeira, segunda) => segunda.data.data.getTime() - primeira.data.data.getTime()
  )
  const escolhidas = avaliacoes.filter((avaliacao) => avaliacao.data.destaque)
  if (escolhidas.length > 0) return escolhidas
  return avaliacoes
    .filter(({ data }) => data.nota === 5 && data.texto.length >= 80 && !data.texto.includes('?'))
    .slice(0, 8)
}

/** Nota média e total de avaliações no Google, se a busca automática já rodou. */
export async function getResumoDasAvaliacoes() {
  return (await getEntry('resumoDasAvaliacoes', 'google'))?.data
}

/**
 * Avisos que ainda não terminaram, com as datas em AAAA-MM-DD. `noAr` diz se o aviso aparece
 * hoje; os outros vão escondidos na página e o navegador mostra no dia certo.
 */
export async function getAvisosVigentes(agora = new Date()) {
  const hoje = dataEmSaoPaulo(agora).data
  return (await getCollection('avisos'))
    .map(({ data }) => ({
      ...data,
      inicio: dataDoConteudo(data.inicio),
      fim: dataDoConteudo(data.fim),
    }))
    .filter((aviso) => aviso.fim >= hoje)
    .map((aviso) => ({ ...aviso, noAr: aviso.inicio <= hoje }))
}

export type DataEspecial = {
  nome: string
  data: string
  funcionamento: 'feriado' | 'fechado' | 'especial'
  abre?: string
  fecha?: string
}

/** Datas especiais de hoje em diante, em ordem, com a data em AAAA-MM-DD. */
export async function getDatasEspeciais(agora = new Date()): Promise<DataEspecial[]> {
  const hoje = dataEmSaoPaulo(agora).data
  return (await getCollection('datasEspeciais'))
    .map(({ data }) => ({ ...data, data: dataDoConteudo(data.data) }))
    .filter((dataEspecial) => dataEspecial.data >= hoje)
    .sort((primeira, segunda) => primeira.data.localeCompare(segunda.data))
}

/** Campeonatos: os próximos (do mais perto ao mais longe) e os já jogados que têm campeão. */
export async function getCampeonatos(agora = new Date()) {
  const todos = await getCollection('campeonatos')
  const hoje = new Date(agora)
  hoje.setHours(0, 0, 0, 0)
  const proximos = todos
    .filter((campeonato) => campeonato.data.data >= hoje)
    .sort((primeiro, segundo) => primeiro.data.data.getTime() - segundo.data.data.getTime())
  const anteriores = todos
    .filter((campeonato) => campeonato.data.data < hoje && campeonato.data.campeao)
    .sort((primeiro, segundo) => segundo.data.data.getTime() - primeiro.data.data.getTime())
  return { proximos, anteriores }
}

export const TEMAS_FAQ = {
  reservas: 'Reservas e pagamento',
  precos: 'Preços e tempo',
  idade: 'Idade e cadastro',
  convivencia: 'Comida e convivência',
  jogos: 'Jogos e equipamentos',
} as const

/** Perguntas frequentes agrupadas por tema, na ordem de `TEMAS_FAQ`. */
export async function getFaq() {
  const perguntas = (await getCollection('faq')).sort(porOrdem)
  return Object.entries(TEMAS_FAQ)
    .map(([id, titulo]) => ({
      id,
      titulo,
      perguntas: perguntas.filter((pergunta) => pergunta.data.tema === id),
    }))
    .filter((tema) => tema.perguntas.length > 0)
}

export async function getRegras() {
  return (await getCollection('regras')).sort(porOrdem)
}

export const CATEGORIAS_CARDAPIO = {
  bebidas: 'Bebidas',
  salgados: 'Salgados',
  lanches: 'Lanches',
  doces: 'Doces',
} as const

/** Itens disponíveis do cardápio, agrupados por categoria. */
export async function getCardapio() {
  const itens = (await getCollection('cardapio', (item) => item.data.disponivel)).sort(porOrdem)
  return Object.entries(CATEGORIAS_CARDAPIO).map(([id, titulo]) => ({
    id,
    titulo,
    itens: itens.filter((item) => item.data.categoria === id),
  }))
}

/** Fotos do espaço arrastadas no painel (`fotos-do-espaco/lista.yaml`), sem as das salas. */
export async function getFotosDoEspaco() {
  return (await getEntry('fotosDoEspaco', 'lista'))?.data.fotos ?? []
}
