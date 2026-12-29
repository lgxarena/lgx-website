/**
 * Busca as avaliações do Google da LGX Arena e grava as novas no painel (issue #29).
 *
 * Roda todo dia pela Action `avaliacoes.yml`, mas também dá para rodar à mão:
 *   GOOGLE_CLIENT_ID=… GOOGLE_CLIENT_SECRET=… GOOGLE_REFRESH_TOKEN=… node scripts/buscar-avaliacoes.mjs
 *
 * - Usa a API do Perfil da Empresa no Google com a conta que administra o perfil.
 * - Cada avaliação nova vira um arquivo em `src/content/avaliacoes/` com `destaque: false`:
 *   só aparece no site depois que a equipe marca "Mostrar no site" no painel.
 * - Avaliações que já existem (mesmo `idGoogle`) não são tocadas, para não desfazer edições.
 * - Avaliações só com estrelas, sem texto, ficam de fora: o carrossel precisa do texto.
 * - A nota média e o total vão para `src/content/resumo-das-avaliacoes/google.yaml`.
 */
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

const PASTA = 'src/content/avaliacoes'
const RESUMO = 'src/content/resumo-das-avaliacoes/google.yaml'
const ESTRELAS = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 }

const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN } = process.env
// Opcionais: sem eles, o script usa a primeira conta e o primeiro perfil que encontrar.
const { GOOGLE_CONTA, GOOGLE_PERFIL } = process.env

if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REFRESH_TOKEN) {
  console.log('Credenciais do Google não configuradas; nada a fazer.')
  process.exit(0)
}

async function pedir(url, opcoes = {}) {
  const resposta = await fetch(url, opcoes)
  if (!resposta.ok) {
    throw new Error(`${resposta.status} em ${url.split('?')[0]}: ${await resposta.text()}`)
  }
  return resposta.json()
}

async function tokenDeAcesso() {
  const { access_token } = await pedir('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      client_id: GOOGLE_CLIENT_ID,
      client_secret: GOOGLE_CLIENT_SECRET,
      refresh_token: GOOGLE_REFRESH_TOKEN,
      grant_type: 'refresh_token',
    }),
  })
  return access_token
}

/** `accounts/123` e `locations/456`, dos segredos ou do primeiro que a conta enxerga. */
async function contaEPerfil(token) {
  const cabecalho = { headers: { Authorization: `Bearer ${token}` } }
  const conta =
    GOOGLE_CONTA ||
    (await pedir('https://mybusinessaccountmanagement.googleapis.com/v1/accounts', cabecalho))
      .accounts?.[0]?.name
  if (!conta) throw new Error('Nenhuma conta do Perfil da Empresa encontrada.')

  const perfil =
    GOOGLE_PERFIL ||
    (
      await pedir(
        `https://mybusinessbusinessinformation.googleapis.com/v1/${conta}/locations?readMask=name,title`,
        cabecalho
      )
    ).locations?.[0]?.name
  if (!perfil) throw new Error(`Nenhum perfil encontrado em ${conta}.`)
  return { conta, perfil }
}

async function buscarAvaliacoes(token, conta, perfil) {
  const avaliacoes = []
  let resumo
  let pagina = ''
  do {
    const url = `https://mybusiness.googleapis.com/v4/${conta}/${perfil}/reviews?pageSize=50${pagina ? `&pageToken=${pagina}` : ''}`
    const resposta = await pedir(url, { headers: { Authorization: `Bearer ${token}` } })
    avaliacoes.push(...(resposta.reviews ?? []))
    resumo = { nota: resposta.averageRating, total: resposta.totalReviewCount }
    pagina = resposta.nextPageToken ?? ''
  } while (pagina)
  return { avaliacoes, resumo }
}

/** O Google junta tradução e original ("(Translated by Google) … (Original) …"): fica o original. */
/**
 * O Google junta a tradução automática ao texto. Dois formatos:
 * - "texto em português\n\n(Translated by Google)\ntradução": fica o que vem antes;
 * - "(Translated by Google) tradução\n\n(Original)\ntexto original": fica o que vem depois.
 */
function textoOriginal(comentario = '') {
  const original = comentario.split('(Original)')[1]
  if (original !== undefined) return original.trim()
  const [antes, depois = ''] = comentario.split('(Translated by Google)')
  return (antes.trim() || depois).trim()
}

const paraSlug = (texto) =>
  texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'avaliacao'

/** Strings em JSON são YAML válido e evitam problemas com aspas, dois-pontos e quebras de linha. */
const yaml = (campos) =>
  Object.entries(campos)
    .filter(([, valor]) => valor !== undefined)
    .map(([chave, valor]) => `${chave}: ${JSON.stringify(valor)}`)
    .join('\n') + '\n'

async function idsJaGravados() {
  await mkdir(PASTA, { recursive: true })
  const arquivos = await readdir(PASTA)
  const ids = new Set()
  for (const arquivo of arquivos) {
    const conteudo = await readFile(path.join(PASTA, arquivo), 'utf8')
    const id = conteudo.match(/^idGoogle:\s*['"]?([^'"\n]+)/m)?.[1]
    if (id) ids.add(id.trim())
  }
  return { ids, arquivos: new Set(arquivos) }
}

const token = await tokenDeAcesso()
const { conta, perfil } = await contaEPerfil(token)
const { avaliacoes, resumo } = await buscarAvaliacoes(token, conta, perfil)
const { ids, arquivos } = await idsJaGravados()

let novas = 0
for (const avaliacao of avaliacoes) {
  const texto = textoOriginal(avaliacao.comment)
  if (!texto || ids.has(avaliacao.reviewId)) continue

  const autor = avaliacao.reviewer?.isAnonymous
    ? 'Cliente do Google'
    : (avaliacao.reviewer?.displayName ?? 'Cliente do Google')
  const base = paraSlug(autor)
  let nome = `${base}.yaml`
  for (let numero = 2; arquivos.has(nome); numero++) nome = `${base}-${numero}.yaml`
  arquivos.add(nome)

  await writeFile(
    path.join(PASTA, nome),
    yaml({
      autor,
      fotoAutor: avaliacao.reviewer?.isAnonymous ? undefined : avaliacao.reviewer?.profilePhotoUrl,
      nota: ESTRELAS[avaliacao.starRating] ?? 5,
      texto,
      data: avaliacao.createTime.slice(0, 10),
      destaque: false,
      idGoogle: avaliacao.reviewId,
    })
  )
  novas++
}

if (resumo.nota && resumo.total) {
  await mkdir(path.dirname(RESUMO), { recursive: true })
  await writeFile(RESUMO, yaml({ nota: Math.round(resumo.nota * 10) / 10, total: resumo.total }))
}

console.log(
  `${avaliacoes.length} avaliações no Google (nota ${resumo.nota ?? '?'}); ${novas} novas com texto gravadas.`
)
