/**
 * Autoriza a busca automática de avaliações (issue #29) e guarda as credenciais nos segredos
 * do repositório, sem mostrar nenhuma delas na tela. Rodar uma vez, no seu computador:
 *   node scripts/autorizar-google.mjs
 *
 * Pede o ID e a chave secreta do cliente OAuth (tipo "App para computador", criado no Google
 * Cloud), abre o login do Google com a conta que administra o perfil da LGX e grava
 * GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET e GOOGLE_REFRESH_TOKEN com o `gh secret set`.
 */
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { createInterface } from 'node:readline/promises'

const ESCOPO = 'https://www.googleapis.com/auth/business.manage'

const leitor = createInterface({ input: process.stdin, output: process.stdout })
const clienteId = (await leitor.question('ID do cliente OAuth: ')).trim()
const segredo = (await leitor.question('Chave secreta do cliente OAuth: ')).trim()
leitor.close()

function gravarSegredo(nome, valor) {
  return new Promise((resolver, rejeitar) => {
    const gh = spawn('gh', ['secret', 'set', nome], { stdio: ['pipe', 'inherit', 'inherit'] })
    gh.on('close', (codigo) =>
      codigo === 0 ? resolver() : rejeitar(new Error(`gh saiu com ${codigo}`))
    )
    gh.stdin.end(valor)
  })
}

const servidor = createServer()
await new Promise((resolver) => servidor.listen(0, '127.0.0.1', resolver))
const retorno = `http://127.0.0.1:${servidor.address().port}`

const login = new URL('https://accounts.google.com/o/oauth2/v2/auth')
login.search = new URLSearchParams({
  client_id: clienteId,
  redirect_uri: retorno,
  response_type: 'code',
  scope: ESCOPO,
  access_type: 'offline',
  prompt: 'consent',
}).toString()

console.log('\nAbra este link e entre com a conta que administra o perfil da LGX no Google:\n')
console.log(login.toString(), '\n')

const codigo = await new Promise((resolver, rejeitar) => {
  servidor.on('request', (pedido, resposta) => {
    const parametros = new URL(pedido.url, retorno).searchParams
    resposta.setHeader('Content-Type', 'text/plain; charset=utf-8')
    if (parametros.get('code')) {
      resposta.end('Pronto, pode fechar esta aba e voltar ao terminal.')
      resolver(parametros.get('code'))
    } else {
      resposta.end('A autorização não foi concluída.')
      rejeitar(new Error(parametros.get('error') ?? 'sem código de autorização'))
    }
    servidor.close()
  })
})

const resposta = await fetch('https://oauth2.googleapis.com/token', {
  method: 'POST',
  body: new URLSearchParams({
    client_id: clienteId,
    client_secret: segredo,
    code: codigo,
    redirect_uri: retorno,
    grant_type: 'authorization_code',
  }),
})
const { refresh_token: tokenDeRenovacao, error } = await resposta.json()
if (!tokenDeRenovacao) throw new Error(`O Google não devolveu o token: ${error ?? resposta.status}`)

await gravarSegredo('GOOGLE_CLIENT_ID', clienteId)
await gravarSegredo('GOOGLE_CLIENT_SECRET', segredo)
await gravarSegredo('GOOGLE_REFRESH_TOKEN', tokenDeRenovacao)
console.log('\nSegredos gravados no repositório. Rode a Action "Avaliações do Google" para testar.')
