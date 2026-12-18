/**
 * Data e hora em São Paulo, independente do fuso de quem visita ou de onde o build roda.
 * Usada no build (avisos, datas especiais) e no navegador (status "Aberto agora").
 */
export type DataEmSaoPaulo = {
  /** AAAA-MM-DD, o mesmo formato das datas salvas pelo painel. */
  data: string
  /** 0 = domingo … 6 = sábado. */
  diaDaSemana: number
  /** HH:MM, 24 horas. */
  hora: string
}

const formato = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** O dia de hoje em São Paulo, ou `diasAMais` dias depois (a hora é sempre a de agora). */
export function dataEmSaoPaulo(agora = new Date(), diasAMais = 0): DataEmSaoPaulo {
  const partes = Object.fromEntries(
    formato.formatToParts(agora).map((parte) => [parte.type, parte.value])
  )
  // Conta os dias em UTC a partir da data de São Paulo, para não pular nem repetir um dia.
  const dia = new Date(Date.UTC(+partes.year, +partes.month - 1, +partes.day + diasAMais))
  return {
    data: dia.toISOString().slice(0, 10),
    diaDaSemana: dia.getUTCDay(),
    hora: `${partes.hour}:${partes.minute}`,
  }
}

/** Data do conteúdo (o YAML vira `Date` à meia-noite UTC) no formato AAAA-MM-DD. */
export function dataDoConteudo(data: Date) {
  return data.toISOString().slice(0, 10)
}
