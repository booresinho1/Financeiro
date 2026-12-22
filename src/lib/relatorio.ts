import { proximosVencimentos, vencimentosDoMes } from '@/lib/dashboardResumo'
import { somarMeses } from '@/lib/datas'
import { mesesAte, montarDre, type Dre } from '@/lib/dre'
import { projetarFluxoCaixa, type MesFluxo } from '@/lib/fluxoCaixa'
import { resumirOrcamentos, saldoDevedorDoCartao, somarDias, type Caixa, type ResumoOrcamentos } from '@/lib/inicio'
import { idsDespesasFixas } from '@/lib/ritmo'
import type {
  CartaoResumo,
  Conta,
  CustoFixo,
  Despesa,
  Divida,
  Entrada,
  Movimentacao,
  Orcamento,
  PagamentoCustoFixo,
  Parcela,
} from '@/types/finance'

/** Quantos dias à frente entram em "o que pagar e quando". */
export const DIAS_CONTAS_RELATORIO = 15
const MESES_PROJECAO = 12
const MAX_MESES_DIVIDA = 24

export interface DadosRelatorio {
  hoje: string
  caixa: Caixa
  cartoes: CartaoResumo[]
  contas: Conta[]
  despesas: Despesa[]
  entradas: Entrada[]
  movimentacoes: Movimentacao[]
  custosFixos: CustoFixo[]
  pagamentos: PagamentoCustoFixo[]
  parcelas: Parcela[]
  dividas: Divida[]
  orcamentos: Orcamento[]
  /** transações do banco esperando conciliação */
  pendentes: number
}

export interface ContaAPagar {
  id: string
  data: string
  nome: string
  detalhe: string
  valor: number
  vencido: boolean
  fatura: boolean
}

export type SituacaoParcela = 'paga' | 'atrasada' | 'pendente'

export interface DividaRelatorio {
  id: string
  nome: string
  valorParcela: number
  /** uma por parcela não cancelada, na ordem */
  parcelas: { situacao: SituacaoParcela; data: string }[]
  pagas: number
  pago: number
  falta: number
  termina: string | null
}

export interface Relatorio {
  hoje: string
  /** YYYY-MM */
  mes: string
  geradoEm: Date
  caixa: Caixa
  /** mês anterior (0) e mês atual (1) */
  dre: Dre
  contas: ContaAPagar[]
  contasAte: string
  orcamentos: ResumoOrcamentos
  /** limite do orçamento por categoria */
  limites: Record<string, number>
  /** o que saiu no mês (lançado + a lançar), separado como na barra "Para onde foi" */
  composicao: { fixos: number; parcelas: number; diaADia: number }
  /** saldo previsto no fim do mês atual: o ponto de partida da projeção */
  saldoFimDoMes: number
  /** os 12 meses depois do atual */
  projecao: MesFluxo[]
  dividas: DividaRelatorio[]
  /** saldo devedor no começo de cada mês, por dívida (mesma ordem de `dividas`) */
  devedor: { mes: string; valores: number[] }[]
  pendentes: number
}

const emAberto = (p: Parcela) => p.status === 'PENDENTE' || p.status === 'ATRASADA'

function contasAPagar(d: DadosRelatorio, ate: string): ContaAPagar[] {
  const vencimentos = proximosVencimentos(
    { custosFixos: d.custosFixos, pagamentos: d.pagamentos, parcelas: d.parcelas, dividas: d.dividas },
    d.hoje,
    DIAS_CONTAS_RELATORIO
  ).map((v) => ({ ...v, nome: v.descricao, fatura: false }))

  // no saldo pelos lançamentos a compra no cartão já saiu: a fatura só entra com banco conectado
  const faturas: ContaAPagar[] =
    d.caixa.origemSaldo !== 'banco'
      ? []
      : d.cartoes.flatMap((c) => {
          const valor = saldoDevedorDoCartao(c)
          const data = c.faturaAberta.vencimentoEstimado ?? d.caixa.fimDoMes
          if (valor < 1 || data > ate) return []
          return [
            {
              id: `fatura-${c.id}`,
              data,
              nome: `Fatura ${c.banco}`,
              detalhe: 'Cartão',
              valor,
              vencido: data < d.hoje,
              fatura: true,
            },
          ]
        })

  return [...vencimentos, ...faturas].sort((a, b) => a.data.localeCompare(b.data))
}

function limitesPorCategoria(orcamentos: Orcamento[]): Record<string, number> {
  const daCategoria: Record<string, number> = {}
  const dasSubs: Record<string, number> = {}
  for (const o of orcamentos) {
    if (o.valorOrcado <= 0) continue
    const alvo = o.subcategoria ? dasSubs : daCategoria
    alvo[o.categoria] = (alvo[o.categoria] ?? 0) + o.valorOrcado
  }
  // o orçamento da categoria inteira vale mais que a soma das subcategorias
  return { ...dasSubs, ...daCategoria }
}

function resumirDividas(d: DadosRelatorio): DividaRelatorio[] {
  return d.dividas
    .map((divida) => {
      const lista = d.parcelas
        .filter((p) => p.idDivida === divida.id && p.status !== 'CANCELADA')
        .sort((a, b) => a.numeroParcela - b.numeroParcela)
      const parcelas = lista.map((p) => ({
        data: p.dataVencimento,
        situacao: (p.status === 'PAGA'
          ? 'paga'
          : p.status === 'ATRASADA' || p.dataVencimento < d.hoje
            ? 'atrasada'
            : 'pendente') as SituacaoParcela,
      }))
      const pagas = lista.filter((p) => p.status === 'PAGA')
      return {
        id: divida.id,
        nome: divida.descricao,
        valorParcela: divida.valorParcela,
        parcelas,
        pagas: pagas.length,
        pago: pagas.reduce((s, p) => s + (p.valorPago || p.valorPrevisto), 0),
        falta: lista.filter(emAberto).reduce((s, p) => s + p.valorPrevisto, 0),
        termina: lista.length ? lista[lista.length - 1].dataVencimento : null,
      }
    })
    .filter((x) => x.falta > 0)
    .sort((a, b) => b.falta - a.falta)
}

/** Quanto ainda se deve no começo de cada mês: a parcela atrasada continua devida no mês atual. */
function saldoDevedorPorMes(dividas: DividaRelatorio[], parcelas: Parcela[], mes: string) {
  const abertas = dividas.map((dv) =>
    parcelas
      .filter((p) => p.idDivida === dv.id && emAberto(p))
      .map((p) => ({ mes: p.dataVencimento.slice(0, 7) < mes ? mes : p.dataVencimento.slice(0, 7), valor: p.valorPrevisto }))
  )
  const ultimo = abertas.flat().reduce((m, p) => (p.mes > m ? p.mes : m), mes)
  const serie: { mes: string; valores: number[] }[] = []
  for (let i = 0; i < MAX_MESES_DIVIDA; i++) {
    const m = somarMeses(`${mes}-01`, i).slice(0, 7)
    serie.push({ mes: m, valores: abertas.map((ps) => ps.filter((p) => p.mes >= m).reduce((s, p) => s + p.valor, 0)) })
    // um mês já zerado no fim mostra que acabou
    if (m > ultimo && i >= 5) break
  }
  return serie
}

export function montarRelatorio(d: DadosRelatorio): Relatorio {
  const mes = d.hoje.slice(0, 7)
  const dadosVencimentos = { custosFixos: d.custosFixos, pagamentos: d.pagamentos, parcelas: d.parcelas, dividas: d.dividas }

  // mesma conta do DRE da tela: no mês atual, o que ainda vai vencer entra como "a lançar"
  const aLancar = vencimentosDoMes(dadosVencimentos, mes, d.hoje)
  const dre = montarDre(d.despesas, d.entradas, mesesAte(mes, 2), {
    [mes]: aLancar.reduce((s, v) => s + v.valor, 0),
  })

  const ids = idsDespesasFixas(d.parcelas, d.pagamentos)
  const composicao = { fixos: 0, parcelas: 0, diaADia: 0 }
  for (const x of d.despesas) {
    if (x.data.slice(0, 7) !== mes) continue
    if (ids.fixosIds.has(x.id)) composicao.fixos += x.valor
    else if (ids.parcelasIds.has(x.id)) composicao.parcelas += x.valor
    else composicao.diaADia += x.valor
  }
  for (const v of aLancar) {
    if (v.detalhe.startsWith('Parcela')) composicao.parcelas += v.valor
    else composicao.fixos += v.valor
  }

  // a projeção da tela parte do saldo pelos lançamentos; com banco, parte do saldo real menos a fatura
  const fluxo = projetarFluxoCaixa(
    {
      contas: d.contas,
      despesas: d.despesas,
      entradas: d.entradas,
      movimentacoes: d.movimentacoes,
      custosFixos: d.custosFixos,
      pagamentos: d.pagamentos,
      parcelas: d.parcelas,
    },
    d.hoje,
    MESES_PROJECAO + 1
  )
  const inicioApp = fluxo[0].saldo - fluxo[0].resultado
  const inicio = d.caixa.origemSaldo === 'banco' ? d.caixa.saldo - d.caixa.fatura : inicioApp
  const ajuste = inicio - inicioApp

  const dividas = resumirDividas(d)
  const contasAte = somarDias(d.hoje, DIAS_CONTAS_RELATORIO)

  return {
    hoje: d.hoje,
    mes,
    geradoEm: new Date(),
    caixa: d.caixa,
    dre,
    contas: contasAPagar(d, contasAte),
    contasAte,
    orcamentos: resumirOrcamentos(d.orcamentos, d.despesas, mes, d.hoje),
    limites: limitesPorCategoria(d.orcamentos),
    composicao,
    saldoFimDoMes: fluxo[0].saldo + ajuste,
    projecao: fluxo.slice(1).map((l) => ({ ...l, saldo: l.saldo + ajuste })),
    dividas,
    devedor: saldoDevedorPorMes(dividas, d.parcelas, mes),
    pendentes: d.pendentes,
  }
}
