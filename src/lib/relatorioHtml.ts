import { nomeDoMes, rotuloMes } from '@/lib/dre'
import { nomeBonito } from '@/lib/format'
import { somarDias } from '@/lib/inicio'
import type { ContaAPagar, Relatorio } from '@/lib/relatorio'

/**
 * O relatório em PDF: uma página HTML pronta para imprimir (A4), com os gráficos em SVG.
 * Página 1 é o painel visual; as seguintes, os detalhes.
 */

const C = {
  ink: '#0f1720', soft: '#4a5562', faint: '#8b95a1', line: '#e4e8ed', bg2: '#f4f6f8',
  brand: '#0f766e', brand2: '#14b8a6', red: '#dc3b2f', amber: '#d98a0b', amberTxt: '#a86a06',
  green: '#16a34a',
}
const CORES_DIVIDAS = [C.brand, C.brand2, '#5eb8ad', '#0b4f4a', '#7c9c97', C.amber]

// ---------------------------------------------------------------------------
// utilitários
// ---------------------------------------------------------------------------

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const fmt = (v: number, casas = 0) =>
  Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })
const brl = (v: number) => `${v < -0.5 ? '−' : ''}R$ ${fmt(v)}`
const comSinal = (v: number) => `${v < -0.5 ? '−' : '+'}${fmt(v)}`
const pct1 = (v: number) => `${fmt(v, Math.abs(v) < 10 ? 1 : 0)}%`
const curto = (v: number) =>
  Math.abs(v) < 1000 ? fmt(v) : `${(Math.abs(v) / 1000).toFixed(1).replace('.', ',').replace(',0', '')}k`
const corta = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)
const nome = (s: string) => nomeBonito(s || 'Sem categoria')
const r1 = (v: number) => Math.round(v * 10) / 10

const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const MES_ABREV = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const mesAbrev = (ym: string) => MES_ABREV[Number(ym.slice(5, 7)) - 1]
const diaDaSemana = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`).getDay()
const diasEntre = (de: string, ate: string) =>
  Math.round((Date.parse(`${ate.slice(0, 10)}T12:00:00Z`) - Date.parse(`${de.slice(0, 10)}T12:00:00Z`)) / 86_400_000)
const diasDoMes = (ym: string) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate()
const plural = (n: number, um: string, varios: string) => (n === 1 ? um : varios)

const svg = (w: number, h: number, corpo: string) =>
  `<svg width="100%" viewBox="0 0 ${r1(w)} ${r1(h)}" xmlns="http://www.w3.org/2000/svg">${corpo}</svg>`

interface OpTexto {
  fs?: number
  c?: string
  a?: 'start' | 'middle' | 'end'
  w?: number
}
const t = (x: number, y: number, s: string | number, o: OpTexto = {}) =>
  `<text x="${r1(x)}" y="${r1(y)}" font-size="${o.fs ?? 9}" fill="${o.c ?? C.soft}" text-anchor="${o.a ?? 'middle'}" font-weight="${o.w ?? 400}">${esc(String(s))}</text>`
const rect = (x: number, y: number, w: number, h: number, extra: string) =>
  `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(Math.max(w, 0))}" height="${r1(Math.max(h, 0))}" ${extra}/>`
const linha = (x1: number, y1: number, x2: number, y2: number, extra: string) =>
  `<line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" ${extra}/>`

/** Escala "redonda" para eixos: 1, 2, 2,5 ou 5 × 10^n. */
function passoBonito(bruto: number): number {
  if (bruto <= 0) return 1
  const ordem = 10 ** Math.floor(Math.log10(bruto))
  const f = bruto / ordem
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * ordem
}

function mistura(a: string, b: string, f: number): string {
  const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))
  const A = rgb(a)
  const B = rgb(b)
  const k = Math.min(Math.max(f, 0), 1)
  return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * k)).join(',')})`
}

const vazio = (texto: string) => `<p class="vazio">${esc(texto)}</p>`

function variacao(atual: number, antes: number): number | null {
  return antes > 0 ? ((atual - antes) / antes) * 100 : null
}

// ---------------------------------------------------------------------------
// página 1
// ---------------------------------------------------------------------------

function cabecalho(r: Relatorio): string {
  const { dre, caixa } = r
  const totalDias = diasDoMes(r.mes)
  const dia = Number(r.hoje.slice(8, 10))
  const entrou = dre.totalReceitas[1]
  const saiu = dre.totalDespesas[1]
  const res = dre.resultado[1]
  const antes = mesAbrev(dre.meses[0])
  const vE = variacao(entrou, dre.totalReceitas[0])
  const vS = variacao(saiu, dre.totalDespesas[0])
  const seta = (v: number | null, sobeBom: boolean) =>
    v === null || Math.abs(v) < 0.05
      ? `&nbsp;`
      : `<b class="${v > 0 === sobeBom ? 'c-green' : 'c-red'}">${v > 0 ? '▲' : '▼'} ${pct1(v)}</b> vs ${antes}`
  const gerado = r.geradoEm.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
  const nContas = caixa.contas.length
  return `
  <header class="topo">
    <div class="ident">
      <div class="sup">Relatório financeiro</div>
      <h1>${nomeDoMes(r.mes)} <span>${r.mes.slice(0, 4)}</span></h1>
      <div class="progresso"><span style="width:${r1((dia / totalDias) * 100)}%"></span></div>
      <div class="sub">dia ${dia} de ${totalDias} · gerado ${esc(gerado)}</div>
    </div>
    <div class="numeros">
      <div><div class="rot2">Saldo em conta</div><div class="v ${caixa.saldo < 0 ? 'c-red' : ''}">${brl(caixa.saldo)}</div>
        <div class="d">${caixa.origemSaldo === 'banco' ? `${nContas} ${plural(nContas, 'conta', 'contas')} no banco` : 'pelos lançamentos'}</div></div>
      <div><div class="rot2">Entradas do mês</div><div class="v c-green">${brl(entrou)}</div><div class="d">${seta(vE, true)}</div></div>
      <div><div class="rot2">Saídas do mês</div><div class="v c-red">${brl(saiu)}</div><div class="d">${seta(vS, false)}</div></div>
      <div><div class="rot2">Resultado previsto</div><div class="v ${res < 0 ? 'c-red' : 'c-brand'}">${brl(res)}</div>
        <div class="d">${entrou > 0 ? `${pct1((res / entrou) * 100)} do que entrou` : '&nbsp;'}</div></div>
    </div>
  </header>`
}

function cascata(r: Relatorio): { resposta: string; grafico: string } {
  const c = r.caixa
  const contas = c.totalFixos + c.totalParcelas
  type Passo = { rot: [string, string]; valor: number; total?: boolean; cor: string; listra?: boolean; op?: string }
  const passos: Passo[] = [
    { rot: ['Tenho', 'hoje'], valor: c.saldo, total: true, cor: C.brand2 },
    ...(c.totalPrevistas > 0 ? [{ rot: ['Vai', 'entrar'] as [string, string], valor: c.totalPrevistas, cor: C.green, op: '+' }] : []),
    { rot: ['Contas e', 'parcelas'], valor: -contas, cor: C.red, op: '−' },
    ...(c.fatura > 0
      ? [{ rot: ['Fatura', c.faturaVencimento ? dm(c.faturaVencimento) : 'cartão'] as [string, string], valor: -c.fatura, cor: C.amber, listra: true, op: '−' }]
      : []),
    { rot: [c.sobra < 0 ? 'Falta' : 'Sobra', `em ${dm(c.fimDoMes)}`], valor: c.sobra, total: true, cor: c.sobra < 0 ? C.red : C.brand, op: '=' },
  ]
  let corrente = 0
  const barras = passos.map((p) => {
    const de = p.total ? 0 : corrente
    const ate = p.total ? p.valor : corrente + p.valor
    corrente = ate
    return { ...p, de, ate }
  })
  const W = 420, H = 160, pt = 20, pb = 36
  const mn = Math.min(0, ...barras.flatMap((b) => [b.de, b.ate]))
  const mx = Math.max(1, ...barras.flatMap((b) => [b.de, b.ate]))
  const y = (v: number) => pt + ((H - pt - pb) * (mx - v)) / (mx - mn)
  const bw = W / barras.length
  const yRot = H - pb + 13
  let s = `<defs><pattern id="lst" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="${C.amber}"/><rect width="2.5" height="6" fill="#f6c46b"/></pattern></defs>`
  s += linha(0, y(0), W, y(0), `stroke="${C.line}"`)
  barras.forEach((b, i) => {
    const x = i * bw + bw * 0.17, w = bw * 0.66
    const topo = y(Math.max(b.de, b.ate)), base = y(Math.min(b.de, b.ate))
    s += rect(x, topo, w, Math.max(base - topo, 1.5), `rx="4" fill="${b.listra ? 'url(#lst)' : b.cor}"`)
    if (i < barras.length - 1) s += linha(x + w, y(b.ate), (i + 1) * bw + bw * 0.17, y(b.ate), `stroke="${C.faint}" stroke-dasharray="2 2"`)
    if (b.op) {
      s += `<circle cx="${r1(i * bw)}" cy="${r1(yRot - 1)}" r="7" fill="${C.bg2}" stroke="${C.line}"/>`
      s += t(i * bw, yRot + 2.5, b.op, { fs: 10, w: 800 })
    }
    const corValor = b.total ? b.cor : b.cor === C.amber ? C.amberTxt : b.cor
    s += t(x + w / 2, topo - 6, b.total ? brl(b.valor).replace('R$ ', '') : comSinal(b.valor), {
      fs: b.total && i > 0 ? 12.5 : 10.5, w: 800, c: corValor,
    })
    s += t(x + w / 2, yRot, b.rot[0], { fs: 8.5, c: b.total && i > 0 ? C.ink : C.soft, w: b.total && i > 0 ? 700 : 500 })
    s += t(x + w / 2, yRot + 10, b.rot[1], { fs: 8.5, c: b.total && i > 0 ? C.ink : C.soft, w: b.total && i > 0 ? 700 : 500 })
  })
  const resposta =
    (c.sobra >= 0
      ? `Sobram <b class="c-brand">${brl(c.sobra)}</b> em ${dm(c.fimDoMes)}`
      : `Faltam <b class="c-red">${brl(-c.sobra)}</b> em ${dm(c.fimDoMes)}`) +
    (c.fatura > 0 ? ` · já contando a fatura de <b>${brl(c.fatura)}</b>` : '')
  return { resposta, grafico: svg(W, H, s) }
}

/**
 * Quanto dá para gastar por dia: o resultado do mês (o "Resultado de <mês>" do Início) dividido
 * pelos dias que faltam. No ritmo de gasto atual, o dinheiro dá enquanto o gasto acumulado cabe nele.
 */
function porDiaDoResultado(r: Relatorio) {
  const c = r.caixa
  const base = Math.max(r.dre.resultado[1], 0)
  const porDia = base / Math.max(c.diasRestantes, 1)
  const diaOk = (data: string) => porDia > 0 && c.gastoDiario * (diasEntre(r.hoje, data) + 1) <= base + 0.5
  // último dia em que ainda dá, se o ritmo não chega ao fim do mês
  const diasQueDa = c.gastoDiario > 0 ? Math.floor((base + 0.5) / c.gastoDiario) : Infinity
  const acabaEm = diasQueDa < c.diasRestantes ? (diasQueDa > 0 ? somarDias(r.hoje, diasQueDa - 1) : null) : undefined
  return { base, porDia, diaOk, acabaEm, falta: diasQueDa < c.diasRestantes }
}

function status(r: Relatorio): string {
  const c = r.caixa
  const vencidas = r.contas.filter((v) => v.vencido)
  const estouradas = r.orcamentos.linhas
    .filter((l) => l.situacao === 'estourou')
    .sort((a, b) => a.resta - b.resta)
  const nomeOrc = (l: { categoria: string; subcategoria?: string }) =>
    l.subcategoria ? `${nome(l.categoria)} / ${nome(l.subcategoria)}` : nome(l.categoria)

  let nivel: 'bom' | 'atencao' | 'ruim' = 'bom'
  const pd = porDiaDoResultado(r)
  let frase = `Pode gastar ${brl(pd.porDia)} por dia e o seu ritmo cabe no resultado`
  if (r.dre.resultado[1] < 0) {
    nivel = 'ruim'
    frase = `O mês fecha no vermelho: faltam ${brl(-r.dre.resultado[1])}`
  } else if (pd.falta) {
    nivel = 'ruim'
    frase = pd.acabaEm
      ? `No ritmo de gasto atual (${brl(c.gastoDiario)}/dia), o resultado do mês dá até ${dm(pd.acabaEm)}`
      : `No ritmo de gasto atual (${brl(c.gastoDiario)}/dia), o resultado do mês já não dá`
  } else if (vencidas.length) {
    nivel = 'atencao'
    frase = `O ritmo cabe, mas ${vencidas.length} ${plural(vencidas.length, 'conta venceu', 'contas venceram')}`
  } else if (estouradas.length) {
    nivel = 'atencao'
    frase = `O ritmo cabe, mas ${nomeOrc(estouradas[0])} passou do orçamento`
  }
  const sem = {
    bom: { cor: C.green, fundo: '#e3f6e9', icone: '✓', titulo: 'TUDO CERTO' },
    atencao: { cor: C.amber, fundo: '#fdf1dc', icone: '!', titulo: 'ATENÇÃO' },
    ruim: { cor: C.red, fundo: '#fde9e7', icone: '✕', titulo: 'CUIDADO' },
  }[nivel]

  const acoes: { prazo: string; cor: string; texto: string; valor: string; neg?: boolean }[] = []
  if (vencidas.length === 1)
    acoes.push({ prazo: 'HOJE', cor: C.red, texto: `Pagar ${corta(vencidas[0].nome, 22)} (venceu)`, valor: brl(vencidas[0].valor), neg: true })
  else if (vencidas.length > 1)
    acoes.push({ prazo: 'HOJE', cor: C.red, texto: `Pagar ${vencidas.length} contas vencidas`, valor: brl(vencidas.reduce((s, v) => s + v.valor, 0)), neg: true })
  if (c.fatura > 0)
    acoes.push({ prazo: c.faturaVencimento ? `ATÉ ${dm(c.faturaVencimento)}` : 'NO MÊS', cor: C.amber, texto: 'Guardar p/ a fatura', valor: brl(c.fatura) })
  if (estouradas.length)
    acoes.push({ prazo: `ATÉ ${dm(c.fimDoMes)}`, cor: C.amber, texto: `Segurar ${corta(nomeOrc(estouradas[0]), 20)}`, valor: `+${brl(-estouradas[0].resta)}`, neg: true })
  if (r.pendentes > 0) acoes.push({ prazo: 'DEPOIS', cor: C.faint, texto: 'Conciliar o banco', valor: String(r.pendentes) })
  const itens = acoes.length
    ? acoes
        .slice(0, 4)
        .map((a) => `<li><span class="prazo" style="background:${a.cor}">${esc(a.prazo)}</span>${esc(a.texto)}<span class="v num ${a.neg ? 'neg' : ''}">${esc(a.valor)}</span></li>`)
        .join('')
    : `<li><span class="prazo" style="background:${C.green}">OK</span>Nada urgente agora</li>`

  return `
    <div class="card status">
      <div class="semaforo"><div class="bola" style="background:${sem.cor};box-shadow:0 0 0 5px ${sem.fundo}">${sem.icone}</div>
        <div><b style="color:${sem.cor}">${sem.titulo}</b><span>${esc(frase)}</span></div></div>
      <div><div class="q" style="margin-bottom:5px">O que fazer</div><ul class="acoes">${itens}</ul></div>
    </div>`
}

function corDaConta(c: ContaAPagar, hoje: string): string {
  if (c.vencido) return C.red
  if (c.fatura || diasEntre(hoje, c.data) <= 3) return C.amber
  return C.brand
}

function agenda(r: Relatorio): { resposta: string; grafico: string } {
  const W = 690, nDias = 19
  const ini = somarDias(r.hoje, -3)
  const cw = W / nDias
  const SEM = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S']
  const yM = 9, yS = 22, yC = 27, hC = 37, yB = 82, y0 = 106, passo = 30, PW = 88, PH = 26, FOLGA = 5

  // contas do mesmo dia viram uma bolha; vencidas antes da faixa ficam no primeiro dia
  const porDia = new Map<string, ContaAPagar[]>()
  for (const c of r.contas) {
    const data = c.data < ini ? ini : c.data
    porDia.set(data, [...(porDia.get(data) ?? []), c])
  }

  let s = ''
  // meses
  const viradas: number[] = []
  for (let i = 1; i < nDias; i++) if (somarDias(ini, i).slice(8, 10) === '01') viradas.push(i)
  const rotMes = (iso: string) =>
    `${nomeDoMes(iso.slice(0, 7)).toUpperCase()}${iso.slice(0, 4) !== r.hoje.slice(0, 4) ? ` ${iso.slice(0, 4)}` : ''}`
  if (!viradas.length || viradas[0] >= 5) s += t(2, yM, rotMes(ini), { fs: 7.5, a: 'start', c: C.faint, w: 700 })
  for (const i of viradas) {
    s += t(i * cw + 2, yM, rotMes(somarDias(ini, i)), { fs: 7.5, a: 'start', c: C.faint, w: 700 })
    s += linha(i * cw - 1, 0, i * cw - 1, yC + hC + 4, `stroke="${C.line}" stroke-width="1.5"`)
  }
  // quanto dá para gastar em cada dia que falta no mês: verde enquanto o dinheiro dura no ritmo atual
  // base: o resultado do mês (o mesmo "Resultado de <mês>" do Início), dividido pelos dias que faltam
  const { base: baseDia, porDia: porDiaRes, diaOk } = porDiaDoResultado(r)
  const valorDia = porDiaRes >= 10_000 ? curto(porDiaRes) : fmt(porDiaRes)
  const noMes = (data: string) => data >= r.hoje && data <= r.caixa.fimDoMes
  // trilho: o que já passou fica rosado
  const xHoje = 3.5 * cw
  s += linha(cw / 2, yB, xHoje, yB, `stroke="${C.red}" stroke-width="3" opacity=".25" stroke-linecap="round"`)
  s += linha(xHoje, yB, W - cw / 2, yB, `stroke="${C.line}" stroke-width="3" stroke-linecap="round"`)

  const itens: { cx: number; r: number; cor: string; nome: string; valor: number; venceu: boolean }[] = []
  for (let i = 0; i < nDias; i++) {
    const data = somarDias(ini, i)
    const x = i * cw, cx = x + cw / 2
    const doDia = porDia.get(data)
    const passado = data < r.hoje, ehHoje = data === r.hoje
    const wd = diaDaSemana(data), fds = wd === 0 || wd === 6
    const cor = doDia ? (doDia.some((c) => c.vencido) ? C.red : doDia.some((c) => c.fatura || diasEntre(r.hoje, c.data) <= 3) ? C.amber : C.brand) : ''
    s += t(cx, yS, ehHoje ? 'HOJE' : SEM[wd], { fs: ehHoje ? 7 : 7.5, c: ehHoje ? C.ink : C.faint, w: ehHoje ? 800 : 500 })
    let fundo = fds ? C.bg2 : '#fff', borda = C.line, corNum = passado ? '#b8c0c8' : C.soft, peso = 500
    if (doDia) { fundo = cor; borda = cor; corNum = '#fff'; peso = 800 }
    if (ehHoje) { fundo = C.ink; borda = C.ink; corNum = '#fff'; peso = 800 }
    s += rect(x + 2, yC, cw - 4, hC, `rx="5" fill="${fundo}" stroke="${borda}" ${passado && !doDia ? 'opacity=".6"' : ''}`)
    const ponto = noMes(data)
    s += t(cx, ponto ? yC + 14 : yC + 22, Number(data.slice(8, 10)), { fs: 9, c: corNum, w: peso })
    if (ponto) {
      const ok = diaOk(data)
      s += rect(x + 5, yC + 20, cw - 10, 13, `rx="6.5" fill="${ok ? '#dcf5e4' : '#fde2df'}"`)
      s += t(cx, yC + 29.5, valorDia, { fs: 7.4, c: ok ? '#0f7a3d' : C.red, w: 800 })
    }
    if (ehHoje) s += linha(cx, yC + hC, cx, yB + 6, `stroke="${C.ink}" stroke-width="1.5"`)
    if (doDia) {
      const valor = doDia.reduce((a, c) => a + c.valor, 0)
      itens.push({
        cx, cor, valor,
        r: Math.min(4 + Math.sqrt(valor) * 0.22, 15),
        nome: doDia.length === 1 ? corta(doDia[0].nome, 18) : `${corta(doDia[0].nome, 12)} +${doDia.length - 1}`,
        venceu: doDia.some((c) => c.vencido),
      })
    }
  }

  // etiquetas: nenhuma encosta em outra e nenhuma linha atravessa etiqueta
  type Posto = { cx: number; linha: number; px: number }
  const opcoes = (cx: number) => [cx - PW / 2, cx - 8, cx - PW + 8].map((px) => Math.min(Math.max(px, 0), W - PW))
  const cabe = (cx: number, lin: number, px: number, postos: Posto[]) =>
    postos.every((o) => {
      if (o.linha === lin) return px + PW + FOLGA <= o.px || o.px + PW + FOLGA <= px
      if (o.linha < lin) return cx < o.px - 3 || cx > o.px + PW + 3
      return o.cx < px - 3 || o.cx > px + PW + 3
    })
  function organizar(maxLinhas: number): Posto[] | null {
    const postos: Posto[] = []
    let tentativas = 0
    const dfs = (k: number): boolean => {
      if (k === itens.length) return true
      if (++tentativas > 20_000) return false
      for (let lin = 0; lin < maxLinhas; lin++)
        for (const px of opcoes(itens[k].cx)) {
          if (!cabe(itens[k].cx, lin, px, postos)) continue
          postos.push({ cx: itens[k].cx, linha: lin, px })
          if (dfs(k + 1)) return true
          postos.pop()
        }
      return false
    }
    return dfs(0) ? postos : null
  }
  let postos: Posto[] | null = null
  for (let m = 1; m <= 5 && !postos; m++) postos = organizar(m)
  // muitas contas: escada simples, sem a regra das linhas
  if (!postos) postos = itens.map((it, k) => ({ cx: it.cx, linha: k % 5, px: opcoes(it.cx)[0] }))

  let fundoMax = y0
  itens.forEach((it, k) => {
    const { linha: lin, px } = postos![k]
    const ly = y0 + lin * passo
    fundoMax = Math.max(fundoMax, ly + PH)
    s += linha(it.cx, yC + hC, it.cx, yB - it.r, `stroke="${it.cor}" stroke-width="1" stroke-dasharray="2 2"`)
    s += linha(it.cx, yB + it.r, it.cx, ly, `stroke="${it.cor}" stroke-width="1.2"`)
    s += `<circle cx="${r1(it.cx)}" cy="${yB}" r="${r1(it.r)}" fill="${it.cor}" stroke="#fff" stroke-width="2"/>`
    s += rect(px, ly + 1.5, PW, PH, `rx="9" fill="${C.ink}" opacity=".06"`)
    s += rect(px, ly, PW, PH, `rx="9" fill="#fff"`)
    s += rect(px, ly, PW, PH, `rx="9" fill="${it.cor}" opacity=".1"`)
    s += `<circle cx="${r1(it.cx)}" cy="${ly}" r="2.6" fill="${it.cor}"/>`
    s += t(px + 8, ly + 10, it.nome, { fs: 7.6, a: 'start' })
    s += t(px + 8, ly + 21, brl(it.valor), { fs: 9.5, a: 'start', c: it.cor === C.amber ? C.amberTxt : it.cor, w: 800 })
    if (it.venceu) {
      s += rect(px + PW - 42, ly + 13, 36, 10, `rx="5" fill="${C.red}"`)
      s += t(px + PW - 24, ly + 20.5, 'VENCEU', { fs: 6, c: '#fff', w: 800 })
    }
  })

  const total = r.contas.reduce((a, c) => a + c.valor, 0)
  const vencidas = r.contas.filter((c) => c.vencido).length
  const maior = [...r.contas].sort((a, b) => b.valor - a.valor)[0]
  const resposta = !r.contas.length
    ? `Nada para pagar até <b>${dm(r.contasAte)}</b>`
    : `<b>${brl(total)}</b> em ${r.contas.length} ${plural(r.contas.length, 'conta', 'contas')} até ${dm(r.contasAte)}` +
      (vencidas ? ` · <b class="c-red">${vencidas} já ${plural(vencidas, 'venceu', 'venceram')}</b>` : '') +
      (r.contas.length > 1 && maior.valor >= total * 0.4
        ? ` · <b class="c-amber">${esc(corta(maior.nome, 24))} é ${Math.round((maior.valor / total) * 100)}%</b>`
        : '')
  const c = r.caixa
  const yl = fundoMax + 16
  const pilula = (x: number, ok: boolean) =>
    rect(x, yl - 9, 24, 12, `rx="6" fill="${ok ? '#dcf5e4' : '#fde2df'}"`) + t(x + 12, yl - 0.6, valorDia, { fs: 6.8, c: ok ? '#0f7a3d' : C.red, w: 800 })
  let leg = pilula(0, true) + t(30, yl, `pode gastar por dia até ${dm(c.fimDoMes)} · resultado do mês ${brl(baseDia)} ÷ ${c.diasRestantes} dias`, { fs: 7.8, a: 'start', c: C.soft, w: 600 })
  if (porDiaRes <= 0 || !diaOk(c.fimDoMes)) {
    const x2 = 330
    leg += pilula(x2, false) + t(x2 + 30, yl, c.gastoDiario > 0 ? `falta no seu ritmo (você gasta ${brl(c.gastoDiario)}/dia)` : 'falta', { fs: 7.8, a: 'start', c: C.red, w: 600 })
  } else if (c.gastoDiario > 0) {
    leg += t(W, yl, `você gasta ${brl(c.gastoDiario)}/dia · dá até o fim do mês`, { fs: 7.8, a: 'end', c: C.green, w: 600 })
  }
  s += leg
  return { resposta, grafico: svg(W, yl + 4, s) }
}

/** Categorias do mês (lançadas), da maior para a menor. */
function categoriasDoMes(r: Relatorio) {
  return r.dre.despesas
    .filter((l) => l.porMes[1] > 0)
    .map((l) => ({ nome: l.nome, valor: l.porMes[1] }))
    .sort((a, b) => b.valor - a.valor)
}

/** Reparte 100 quadradinhos pelas partes sem perder nenhum no arredondamento. */
function cemQuadrados(valores: number[]): number[] {
  const total = valores.reduce((a, v) => a + v, 0)
  if (total <= 0) return valores.map(() => 0)
  const exatos = valores.map((v) => (v / total) * 100)
  const inteiros = exatos.map(Math.floor)
  let falta = 100 - inteiros.reduce((a, v) => a + v, 0)
  const ordem = exatos.map((v, i) => ({ i, resto: v - Math.floor(v) })).sort((a, b) => b.resto - a.resto)
  for (const { i } of ordem) {
    if (falta <= 0) break
    inteiros[i]++
    falta--
  }
  return inteiros
}

/** Cada R$ 100 que entra: 100 quadradinhos (um por real), a margem e a regra 50/30/20. */
function cadaCem(r: Relatorio): { resposta: string; grafico: string } {
  const entrou = r.dre.totalReceitas[1]
  if (entrou <= 0) return { resposta: 'Sem entradas no mês', grafico: vazio('Nada entrou ainda para dividir.') }
  const { fixos, parcelas, diaADia } = r.composicao
  const sobra = r.dre.resultado[1]
  const partes = [
    { n: 'Contas fixas', v: fixos, cor: C.brand, emoji: '🏠' },
    { n: 'Parcelas', v: parcelas, cor: '#3fb3a3', emoji: '💳' },
    { n: 'Dia a dia', v: diaADia, cor: C.amber, emoji: '🛒' },
    { n: sobra < 0 ? 'Faltou' : 'Sobra', v: Math.abs(sobra), cor: sobra < 0 ? C.red : C.green, emoji: sobra < 0 ? '⚠️' : '💰' },
  ]
  const porCem = (v: number) => (v / entrou) * 100
  // no vermelho os quadradinhos dividem tudo que saiu, e a legenda mostra quanto faltou
  const quadrados = cemQuadrados(sobra < 0 ? partes.slice(0, 3).map((p) => p.v) : partes.map((p) => p.v))
  const W = 250, Q = 10.6, G = 1.9
  let s = ''
  let k = 0
  quadrados.forEach((n, i) => {
    for (let j = 0; j < n; j++, k++) {
      const x = (k % 10) * (Q + G), y = Math.floor(k / 10) * (Q + G)
      s += rect(x, y, Q, Q, `rx="2.6" fill="${partes[i].cor}"`)
    }
  })
  for (; k < 100; k++) s += rect((k % 10) * (Q + G), Math.floor(k / 10) * (Q + G), Q, Q, `rx="2.6" fill="${C.bg2}"`)

  // legenda: quanto de cada R$ 100
  const lx = 138
  partes.forEach((p, i) => {
    const y = 4 + i * 25
    s += `<circle cx="${lx + 8}" cy="${y + 10}" r="9" fill="${p.cor}" opacity=".16"/>`
    s += `<text x="${lx + 8}" y="${y + 13.6}" font-size="10" text-anchor="middle">${p.emoji}</text>`
    s += t(lx + 22, y + 7, p.n, { fs: 7.6, a: 'start' })
    s += t(lx + 22, y + 19, `R$ ${fmt(porCem(p.v), 2)}`, { fs: 10.5, a: 'start', c: p.cor === C.amber ? C.amberTxt : p.cor === '#3fb3a3' ? '#23877a' : p.cor, w: 800 })
  })
  const antes = r.dre.margem[0]
  const m = r.dre.margem[1]
  if (antes !== null && m !== null && Math.abs(m - antes) >= 0.05) {
    const dif = m - antes
    const cor = dif > 0 ? C.green : C.red
    s += rect(lx, 106, W - lx, 15, `rx="7.5" fill="${cor}" opacity=".1"`)
    s += t(lx + (W - lx) / 2, 116.5, `${dif > 0 ? '▲' : '▼'} ${fmt(dif, 1)} p.p. vs ${mesAbrev(r.dre.meses[0])}`, { fs: 7.4, c: cor, w: 800 })
  }

  // regra 50/30/20 em três selos
  const regras = [
    { n: 'Necessidades', emoji: '🏠', v: porCem(fixos + parcelas), ref: 50, ok: porCem(fixos + parcelas) <= 50, dica: 'até' },
    { n: 'Desejos', emoji: '🎉', v: porCem(diaADia), ref: 30, ok: porCem(diaADia) <= 30, dica: 'até' },
    { n: 'Guardar', emoji: '🐷', v: porCem(sobra), ref: 20, ok: porCem(sobra) >= 20, dica: 'mín.' },
  ]
  const sy = 134, sw = (W - 8) / 3
  regras.forEach((g, i) => {
    const x = i * (sw + 4)
    const cor = g.ok ? C.green : g.n === 'Guardar' && g.v < 0 ? C.red : C.amber
    s += rect(x, sy, sw, 34, `rx="8" fill="${cor}" opacity=".1"`)
    s += `<text x="${r1(x + 6)}" y="${sy + 12}" font-size="8">${g.emoji}</text>`
    s += t(x + 18, sy + 11, g.n.toUpperCase(), { fs: 6.2, a: 'start', c: cor === C.amber ? C.amberTxt : cor, w: 800 })
    s += t(x + sw - 7, sy + 11, g.ok ? '✓' : '!', { fs: 8, a: 'end', c: cor === C.amber ? C.amberTxt : cor, w: 800 })
    s += t(x + 7, sy + 26, `${g.v < 0 ? '−' : ''}${fmt(g.v)}`, { fs: 11, a: 'start', c: C.ink, w: 800 })
    s += t(x + sw - 7, sy + 26, `${g.dica} ${g.ref}`, { fs: 7, a: 'end', c: C.faint, w: 600 })
  })

  const resposta =
    sobra >= 0
      ? `Sobram <b class="c-green">R$ ${fmt(porCem(sobra), 2)}</b> de cada R$ 100`
      : `Faltam <b class="c-red">R$ ${fmt(porCem(-sobra), 2)}</b> em cada R$ 100`
  return { resposta, grafico: svg(W, sy + 35, s) }
}

function orcamento(r: Relatorio): { resposta: string; grafico: string } {
  const linhas = [...r.orcamentos.linhas].sort((a, b) => b.percentual - a.percentual)
  if (!linhas.length) return { resposta: 'Sem orçamentos', grafico: vazio('Nenhum orçamento cadastrado.') }
  const vistas = linhas.slice(0, 5)
  const W = 210, rowH = 32, trilho = W / 1.3
  let s = ''
  vistas.forEach((l, i) => {
    const p = l.orcado > 0 ? l.gasto / l.orcado : 0
    const y0 = i * rowH + 2
    const cor = l.situacao === 'estourou' ? C.red : l.situacao === 'atencao' ? C.amber : C.green
    const rotulo = l.subcategoria ? `${nome(l.categoria)} / ${nome(l.subcategoria)}` : nome(l.categoria)
    s += t(0, y0 + 9, corta(rotulo, 17), { fs: 8.5, a: 'start', c: C.ink, w: 600 })
    s += t(W, y0 + 9, l.resta < 0 ? `passou ${brl(-l.resta)}` : `restam ${brl(l.resta)}`, { fs: 8.5, a: 'end', c: cor === C.amber ? C.amberTxt : cor, w: 700 })
    s += rect(0, y0 + 14, trilho, 10, `rx="5" fill="${C.bg2}"`)
    s += rect(0, y0 + 14, Math.min(p, 1) * trilho, 10, `rx="5" fill="${cor}"`)
    if (p > 1) s += rect(trilho - 4, y0 + 14, (Math.min(p, 1.3) - 1) * trilho + 4, 10, `rx="5" fill="${C.red}" opacity=".45"`)
    s += linha(trilho, y0 + 11, trilho, y0 + 27, `stroke="${C.ink}" stroke-width="1.5"`)
    if (p <= 1) s += t(trilho + 5, y0 + 23, `${Math.round(p * 100)}%`, { fs: 7.5, a: 'start', c: C.faint, w: 600 })
  })
  s += t(trilho, vistas.length * rowH + 9, '| = limite', { fs: 7 })
  const dentro = linhas.filter((l) => l.gasto <= l.orcado).length
  const passaram = linhas.filter((l) => l.gasto > l.orcado)
  const resposta =
    `<b class="c-green">${dentro} de ${linhas.length}</b> dentro` +
    (passaram.length === 1
      ? ` · <b class="c-red">${esc(corta(nome(passaram[0].categoria), 14))} passou</b>`
      : passaram.length > 1
        ? ` · <b class="c-red">${passaram.length} passaram</b>`
        : '')
  return { resposta, grafico: svg(W, vistas.length * rowH + 12, s) }
}

function aneis(r: Relatorio): { resposta: string; grafico: string } {
  const W = 210, H = 150
  if (!r.dividas.length) {
    const s =
      `<circle cx="${W / 2}" cy="48" r="26" fill="${C.green}" opacity=".12"/>` +
      t(W / 2, 57, '✓', { fs: 26, c: C.green, w: 800 }) +
      t(W / 2, 98, 'Nenhuma dívida em aberto', { fs: 9, c: C.ink, w: 700 })
    return { resposta: '<b class="c-green">Sem dívidas</b>', grafico: svg(W, 110, s) }
  }
  const vistas = r.dividas.slice(0, 2)
  let s = ''
  vistas.forEach((d, i) => {
    const cx = vistas.length === 1 ? W / 2 : 52 + i * 106, cy = 40, R = 32
    const total = d.pago + d.falta
    const p = total > 0 ? d.pago / total : 0
    const circ = 2 * Math.PI * R
    s += `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${C.bg2}" stroke-width="9"/>`
    if (p > 0)
      s += `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${C.green}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${r1(circ * p)} ${r1(circ)}" transform="rotate(-90 ${cx} ${cy})"/>`
    s += t(cx, cy + 3, `${Math.round(p * 100)}%`, { fs: 13, c: C.ink, w: 800 }) + t(cx, cy + 13, 'pago', { fs: 7, c: C.faint })
    s += t(cx, cy + R + 18, corta(d.nome, 18), { fs: 9, c: C.ink, w: 700 })
    s += t(cx, cy + R + 29, `faltam ${brl(d.falta)}`, { fs: 8 })
    if (d.termina) s += t(cx, cy + R + 40, `termina ${rotuloMes(d.termina.slice(0, 7))}`, { fs: 8, c: C.green, w: 600 })
  })
  // a próxima a acabar libera a parcela no mês seguinte
  const proxima = [...r.dividas].filter((d) => d.termina).sort((a, b) => a.termina!.localeCompare(b.termina!))[0]
  if (proxima?.termina) {
    const livre = somarDias(`${proxima.termina.slice(0, 7)}-28`, 5).slice(0, 7)
    s += rect(0, H - 34, W, 32, `rx="8" fill="${C.green}" opacity=".1"`)
    s += t(10, H - 14, `${nomeDoMes(livre)}/${livre.slice(2, 4)}: + ${brl(proxima.valorParcela)} por mês no bolso`, { fs: 8.5, a: 'start', c: C.ink, w: 700 })
  }
  if (r.dividas.length > 2) s += t(W, 8, `+${r.dividas.length - 2} na pág. 3`, { fs: 7, a: 'end', c: C.faint })
  const totalFalta = r.dividas.reduce((a, d) => a + d.falta, 0)
  const fim = r.dividas.map((d) => d.termina ?? '').sort().pop()
  return {
    resposta: `<b>${brl(totalFalta)}</b>${fim ? ` · zera em <b class="c-green">${rotuloMes(fim.slice(0, 7))}</b>` : ''}`,
    grafico: svg(W, H, s),
  }
}

/** Primeiro mês da projeção em que as parcelas caem, e qual dívida acabou no mês anterior. */
function quedaDeParcela(r: Relatorio): { indice: number; nome: string } | null {
  const p = r.projecao
  for (let k = 1; k < p.length; k++) {
    if (p[k].parcelas < p[k - 1].parcelas - 0.5) {
      const acabou = r.dividas.find((d) => d.termina?.slice(0, 7) === p[k - 1].mes)
      return { indice: k - 1, nome: acabou?.nome ?? 'uma dívida' }
    }
  }
  return null
}

function projecao(r: Relatorio): { resposta: string; grafico: string } {
  const p = r.projecao
  const W = 690, H = 126, pl = 34, pr = 70, pt = 12, mid = 76
  const xs = (i: number) => pl + ((W - pl - pr) * (i + 1.5)) / 13
  const saldos = [r.saldoFimDoMes, ...p.map((l) => l.saldo)]
  const passo = passoBonito((Math.max(...saldos, 0) - Math.min(...saldos, 0)) / 4 || 1)
  const base = Math.floor(Math.min(...saldos, 0) / passo) * passo
  const topo = Math.max(Math.ceil(Math.max(...saldos, 0) / passo) * passo, base + passo)
  const ySaldo = (v: number) => pt + ((mid - pt - 8) * (topo - v)) / (topo - base)
  const maxRes = Math.max(...p.map((l) => Math.abs(l.resultado)), 1)
  const yRes = (v: number) => mid + 20 - (v / maxRes) * 14
  let s = ''
  for (let v = base; v <= topo + 0.5; v += passo)
    s += linha(pl, ySaldo(v), W - pr, ySaldo(v), `stroke="${v === 0 ? '#c3cad2' : C.line}"`) + t(pl - 5, ySaldo(v) + 3, `${v < 0 ? '−' : ''}${curto(v)}`, { fs: 7.5, c: C.faint, a: 'end' })
  const pts = saldos.map((v, i) => ({ x: xs(i - 1), v }))
  const caminho = pts.map((q, i) => `${i ? 'L' : 'M'}${r1(q.x)},${r1(ySaldo(q.v))}`).join(' ')
  const zero = ySaldo(Math.max(base, 0))
  s += `<defs><linearGradient id="gA" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.brand2}" stop-opacity=".35"/><stop offset="1" stop-color="${C.brand2}" stop-opacity="0"/></linearGradient></defs>`
  s += `<path d="${caminho} L${r1(pts[pts.length - 1].x)},${r1(zero)} L${r1(pts[0].x)},${r1(zero)} Z" fill="url(#gA)"/>`
  s += `<path d="${caminho}" fill="none" stroke="${C.brand}" stroke-width="2.5" stroke-linejoin="round"/>`
  s += `<circle cx="${r1(pts[0].x)}" cy="${r1(ySaldo(pts[0].v))}" r="3.5" fill="#fff" stroke="${C.brand}" stroke-width="2"/>`
  s += t(pts[0].x, ySaldo(pts[0].v) - 8, `fim ${mesAbrev(r.mes)}`, { fs: 7.5, c: C.faint })
  p.forEach((l, i) => {
    const neg = l.resultado < 0
    s += `<circle cx="${r1(xs(i))}" cy="${r1(ySaldo(l.saldo))}" r="3.5" fill="${l.saldo < 0 || neg ? C.red : C.brand}" stroke="#fff" stroke-width="1.5"/>`
    const a = yRes(0), b = yRes(l.resultado)
    s += rect(xs(i) - 9, Math.min(a, b), 18, Math.max(Math.abs(b - a), 1), `rx="2" fill="${neg ? C.red : C.green}" opacity=".85"`)
    s += t(xs(i), neg ? b + 9 : b - 3, Math.abs(l.resultado) >= 10_000 ? `${neg ? '−' : '+'}${curto(l.resultado)}` : comSinal(l.resultado), { fs: 7, c: neg ? C.red : C.green, w: 600 })
    s += t(xs(i), H - 3, rotuloMes(l.mes), { fs: 8 })
  })
  s += linha(pl, yRes(0), W - pr, yRes(0), `stroke="${C.line}"`)
  s += t(pl - 5, yRes(0) + 3, 'mês', { fs: 7, c: C.faint, a: 'end' })
  const queda = quedaDeParcela(r)
  if (queda) {
    const yq = ySaldo(p[queda.indice].saldo)
    const acima = yq - 26 > pt
    s += linha(xs(queda.indice), acima ? yq - 6 : yq + 6, xs(queda.indice), acima ? yq - 18 : yq + 18, `stroke="${C.green}"`)
    s += t(xs(queda.indice), acima ? yq - 21 : yq + 26, `quita ${corta(queda.nome, 18)}`, { fs: 7.5, c: C.green, w: 700 })
  }
  const ultimo = p[p.length - 1]
  s += t(W - pr + 8, ySaldo(ultimo.saldo) + 4, brl(ultimo.saldo), { fs: 10.5, c: ultimo.saldo < 0 ? C.red : C.brand, w: 800, a: 'start' })
  if (r.dividas.length && ultimo.parcelas < 0.5) s += t(W - pr + 8, ySaldo(ultimo.saldo) + 15, 'sem dívidas', { fs: 7.5, c: C.green, w: 600, a: 'start' })
  s += t(W - pr + 8, yRes(0) - 6, 'sobra de', { fs: 7, c: C.faint, a: 'start' }) + t(W - pr + 8, yRes(0) + 3, 'cada mês', { fs: 7, c: C.faint, a: 'start' })

  const negativos = p.filter((l) => l.resultado < 0)
  const saldoNeg = p.find((l) => l.saldo < 0)
  const resposta =
    `Saldo ${ultimo.saldo >= r.saldoFimDoMes ? 'sobe' : 'cai'} para <b class="${ultimo.saldo < 0 ? 'c-red' : 'c-brand'}">${brl(ultimo.saldo)}</b>` +
    (saldoNeg
      ? ` · <b class="c-red">fica negativo em ${rotuloMes(saldoNeg.mes)}</b>`
      : negativos.length === 0
        ? ' · todo mês fecha positivo'
        : negativos.length === 1
          ? ` · só <b class="c-red">${nomeDoMes(negativos[0].mes).toLowerCase()}</b> fecha negativo`
          : ` · <b class="c-red">${negativos.length} meses</b> fecham negativos`)
  return { resposta, grafico: svg(W, H, s) }
}

function pagina1(r: Relatorio): string {
  const cas = cascata(r), ag = agenda(r), cem = cadaCem(r), orc = orcamento(r), dv = aneis(r), pj = projecao(r)
  const card = (q: string, x: { resposta: string; grafico: string }) =>
    `<div class="card"><div class="q">${q}</div><div class="r">${x.resposta}</div>${x.grafico}</div>`
  return `
<section class="pagina">
  ${cabecalho(r)}
  <div class="linha l-hero">${card('Como fecho o mês?', cas)}${status(r)}</div>
  <div class="linha">${card('O que pagar e quando?', ag)}</div>
  <div class="linha l-trio">${card('Para onde vai cada R$ 100?', cem)}${card('Estou dentro do orçamento?', orc)}${card('Quanto falta das dívidas?', dv)}</div>
  <div class="linha">${card(`Como fico nos próximos ${r.projecao.length} meses?`, pj)}</div>
</section>`
}

// ---------------------------------------------------------------------------
// página 2 · o mês
// ---------------------------------------------------------------------------

function resultadoDoMes(r: Relatorio): string {
  const d = r.dre
  const [mA, mB] = d.meses
  const W = 420, H = 150, x0 = 96, xMax = W - 74
  const lancado = d.totalDespesas[1] - d.aLancar[1]
  const max = Math.max(d.totalReceitas[0], d.totalReceitas[1], d.totalDespesas[0], d.totalDespesas[1], Math.abs(d.resultado[0]), Math.abs(d.resultado[1]), 1)
  const sx = (v: number) => x0 + ((xMax - x0) * Math.abs(v)) / max
  const chip = (atual: number, antes: number, sobeBom: boolean, absoluto = false) => {
    if (absoluto) {
      const dif = atual - antes
      return Math.abs(dif) < 0.5 ? null : { txt: `${dif > 0 ? '▲' : '▼'} ${curto(dif)}`, bom: dif > 0 === sobeBom }
    }
    const v = variacao(atual, antes)
    return v === null || Math.abs(v) < 0.05 ? null : { txt: `${v > 0 ? '▲' : '▼'} ${pct1(v)}`, bom: v > 0 === sobeBom }
  }
  const linhas = [
    { n: 'Entradas', antes: d.totalReceitas[0], partes: [[d.totalReceitas[1], C.green, '']] as [number, string, string][], chip: chip(d.totalReceitas[1], d.totalReceitas[0], true) },
    {
      n: 'Despesas', antes: d.totalDespesas[0],
      partes: [[lancado, C.red, ''], [d.aLancar[1], 'url(#lstR)', 'a lançar']] as [number, string, string][],
      chip: chip(d.totalDespesas[1], d.totalDespesas[0], false),
    },
    {
      n: 'Resultado', antes: d.resultado[0],
      partes: [[Math.abs(d.resultado[1]), d.resultado[1] < 0 ? C.red : C.brand, '']] as [number, string, string][],
      chip: chip(d.resultado[1], d.resultado[0], true, d.resultado[0] <= 0 || d.resultado[1] < 0), negativo: d.resultado[1] < 0,
    },
  ]
  let s = `<defs><pattern id="lstR" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="#f3b3ad"/><rect width="2" height="5" fill="${C.red}" opacity=".55"/></pattern></defs>`
  s += rect(x0, 2, 9, 6, `rx="2" fill="#cfd6dd"`) + t(x0 + 13, 8, nomeDoMes(mA).toLowerCase(), { fs: 7.5, a: 'start', c: C.faint })
  s += rect(x0 + 70, 1, 9, 8, `rx="2" fill="${C.ink}"`) + t(x0 + 83, 8, nomeDoMes(mB).toLowerCase(), { fs: 7.5, a: 'start', w: 600 })
  linhas.forEach((l, i) => {
    const y = 22 + i * 44
    s += t(0, y + 11, l.n, { fs: 9.5, a: 'start', c: C.ink, w: 700 })
    if (l.chip) {
      s += rect(0, y + 17, 50, 13, `rx="6.5" fill="${l.chip.bom ? C.green : C.red}" opacity=".12"`)
      s += t(25, y + 26.5, l.chip.txt, { fs: 7.5, c: l.chip.bom ? C.green : C.red, w: 800 })
    }
    s += rect(x0, y, Math.max(sx(l.antes) - x0, 1), 8, `rx="4" fill="#cfd6dd"`)
    s += t(Math.max(sx(l.antes), x0 + 1) + 5, y + 7, `${l.antes < -0.5 ? '−' : ''}${fmt(l.antes)}`, { fs: 7.5, a: 'start', c: C.faint })
    let xa = x0, tot = 0
    for (const [v, cor, rot] of l.partes) {
      if (v <= 0) continue
      const w = sx(tot + v) - sx(tot)
      s += rect(xa, y + 12, w, 16, `rx="4" fill="${cor}"`)
      if (rot && w > 44) s += t(xa + w / 2, y + 23.5, rot, { fs: 7, c: '#8f2a22', w: 700 })
      xa += w
      tot += v
    }
    s += t(Math.max(xa, x0) + 5, y + 24.5, `${'negativo' in l && l.negativo ? '−' : ''}R$ ${fmt(tot)}`, { fs: 10, a: 'start', c: 'negativo' in l && l.negativo ? C.red : C.ink, w: 800 })
  })
  return svg(W, H, s)
}

function fontes(r: Relatorio): string {
  const todas = r.dre.receitas.filter((l) => l.porMes[1] > 0).sort((a, b) => b.porMes[1] - a.porMes[1])
  if (!todas.length) return vazio('Nenhuma entrada no mês.')
  const lista =
    todas.length > 3
      ? [...todas.slice(0, 2).map((l) => ({ nome: l.nome, v: l.porMes[1], antes: l.porMes[0] })),
         { nome: 'Outras', v: todas.slice(2).reduce((s, l) => s + l.porMes[1], 0), antes: todas.slice(2).reduce((s, l) => s + l.porMes[0], 0) }]
      : todas.map((l) => ({ nome: l.nome, v: l.porMes[1], antes: l.porMes[0] }))
  const cores = [C.brand, C.brand2, C.green]
  const tot = lista.reduce((a, f) => a + f.v, 0), FW = 250
  let s = '', xf = 0
  lista.forEach((f, i) => {
    const w = (f.v / tot) * FW
    s += rect(xf, 2, Math.max(w - 1.5, 1.5), 12, `rx="3" fill="${cores[i]}"`)
    xf += w
  })
  lista.forEach((f, i) => {
    const x = i * 86
    const v = variacao(f.v, f.antes)
    const dif = f.antes <= 0 ? 'novo' : v === null || Math.abs(v) < 1 ? 'igual' : `${v > 0 ? '▲' : '▼'} ${Math.round(Math.abs(v))}%`
    s += rect(x, 22, 7, 7, `rx="2" fill="${cores[i]}"`) + t(x + 10, 29, corta(nome(f.nome), 14), { fs: 7.5, a: 'start' })
    s += t(x, 41, brl(f.v), { fs: 9, a: 'start', c: C.ink, w: 800 })
    s += t(x + 52, 41, dif, { fs: 7, a: 'start', c: dif.startsWith('▼') ? C.red : dif === 'igual' ? C.faint : C.green, w: 700 })
  })
  return svg(FW, 45, s)
}

function margem(r: Relatorio): string {
  const m = r.dre.margem[1]
  const antes = r.dre.margem[0]
  if (m === null) return vazio('Sem entradas no mês.')
  const dif = antes === null ? null : m - antes
  const topo = Math.max(20, Math.ceil(Math.max(m, antes ?? 0) / 10) * 10)
  const MW = 250, mx = (v: number) => (MW * Math.min(Math.max(v, 0), topo)) / topo
  let s = rect(0, 4, MW, 8, `rx="4" fill="${C.bg2}"`) + rect(0, 4, mx(m), 8, `rx="4" fill="${m < 0 ? C.red : C.brand}"`)
  if (antes !== null) s += linha(mx(antes), 0, mx(antes), 16, `stroke="${C.ink}" stroke-width="1.5"`) + t(mx(antes), 25, mesAbrev(r.dre.meses[0]), { fs: 7 })
  s += t(0, 25, '0%', { fs: 7, c: C.faint, a: 'start' }) + t(MW, 25, `${topo}%`, { fs: 7, c: C.faint, a: 'end' })
  const valor = `${m < 0 ? '−' : ''}R$ ${fmt(m, 2)}`
  const nota =
    antes === null
      ? ''
      : `em ${mesAbrev(r.dre.meses[0])}: ${antes < 0 ? '−' : ''}R$ ${fmt(antes, 2)}` +
        (dif !== null && Math.abs(dif) >= 0.05 ? ` · <em class="${dif > 0 ? 'c-green' : 'c-red'}">${dif > 0 ? '▲' : '▼'} ${fmt(dif, 1)} p.p.</em>` : '')
  return `<div class="margem"><b class="${m < 0 ? 'c-red' : ''}">${valor}</b><span>${nota}</span></div>${svg(MW, 27, s)}`
}

function quando(hoje: string, data: string): string {
  const n = diasEntre(hoje, data)
  if (n < 0) return `venceu há ${-n} ${plural(-n, 'dia', 'dias')}`
  if (n === 0) return 'vence hoje'
  if (n === 1) return 'amanhã'
  return `em ${n} dias`
}

function listaContas(r: Relatorio): string {
  if (!r.contas.length) return vazio(`Nada a pagar até ${dm(r.contasAte)}.`)
  const MAX = 16
  const vistas = r.contas.slice(0, MAX)
  const grupos: { titulo: string; itens: ContaAPagar[] }[] = []
  for (const c of vistas) {
    const titulo = c.vencido
      ? 'Vencidas'
      : `${nomeDoMes(c.data.slice(0, 7))}${c.data.slice(0, 7) > r.mes ? ` · até ${dm(r.contasAte)}` : ''}`
    const g = grupos.find((x) => x.titulo === titulo)
    if (g) g.itens.push(c)
    else grupos.push({ titulo, itens: [c] })
  }
  const max = Math.max(...vistas.map((c) => c.valor), 1)
  const html = grupos
    .map(
      (g) => `
    <div class="lc-grupo"><span>${esc(g.titulo)}</span><b>${brl(g.itens.reduce((a, c) => a + c.valor, 0))}</b></div>
    ${g.itens
      .map((c) => {
        const cor = corDaConta(c, r.hoje)
        const corTxt = c.vencido ? C.red : cor === C.amber ? C.amberTxt : C.faint
        return `<div class="lc">
        <div class="lc-data" style="background:${cor}"><b>${c.data.slice(8, 10)}</b><span>${mesAbrev(c.data.slice(0, 7))}</span></div>
        <div class="lc-desc"><b>${esc(corta(c.nome, 26))}</b><span style="color:${corTxt}">${esc(c.detalhe)} · ${quando(r.hoje, c.data)}</span></div>
        <div class="lc-barra"><span style="width:${r1((c.valor / max) * 100)}%;background:${cor}"></span></div>
        <div class="lc-v">${fmt(c.valor)}</div>
      </div>`
      })
      .join('')}`
    )
    .join('')
  const resto = r.contas.length - vistas.length
  return html + (resto > 0 ? `<p class="mais">+ ${resto} ${plural(resto, 'conta', 'contas')} até ${dm(r.contasAte)}</p>` : '')
}

function listaCategorias(r: Relatorio): string {
  const todas = categoriasDoMes(r)
  if (!todas.length) return vazio('Nenhuma despesa lançada no mês.')
  const MAX = 10
  const cats =
    todas.length > MAX + 1
      ? [...todas.slice(0, MAX), { nome: `Outras (${todas.length - MAX})`, valor: todas.slice(MAX).reduce((s, c) => s + c.valor, 0), outras: true }]
      : todas
  const linhas = cats.map((c) => ({ ...c, limite: 'outras' in c ? undefined : r.limites[c.nome] }))
  const max = Math.max(...linhas.map((l) => Math.max(l.valor, l.limite ?? 0)), 1)
  return (
    linhas
      .map((l) => {
        const p = l.limite ? l.valor / l.limite : null
        const corB = p === null ? '#9fd8cf' : p >= 1 ? C.red : p >= 0.8 ? C.amber : C.green
        const chip =
          p === null
            ? '<span class="chip neutro">sem limite</span>'
            : `<span class="chip" style="background:${corB}1f;color:${p >= 1 ? C.red : p >= 0.8 ? C.amberTxt : C.green}">${Math.round(p * 100)}%</span>`
        return `<div class="lcat">
      <div class="lcat-n">${esc(corta('outras' in l ? l.nome : nome(l.nome), 14))}</div>
      <div class="lcat-barra"><span style="width:${r1((l.valor / max) * 100)}%;background:${corB}"></span>${l.limite ? `<i style="left:${r1((l.limite / max) * 100)}%"></i>` : ''}</div>
      <div class="lcat-v">${fmt(l.valor)}${l.limite ? `<small> / ${fmt(l.limite)}</small>` : ''}</div>
      ${chip}
    </div>`
      })
      .join('') +
    `<div class="lcat total"><div class="lcat-n">Total</div><div></div><div class="lcat-v">${fmt(todas.reduce((a, c) => a + c.valor, 0))}</div><span></span></div>`
  )
}

function pagina2(r: Relatorio): string {
  const [mA, mB] = r.dre.meses
  return `
<section class="pagina">
  <div class="secao"><span>Detalhes · o mês</span><span>${nomeDoMes(r.mes)} ${r.mes.slice(0, 4)}</span></div>
  <h2>Resultado do mês <span class="dica">${nomeDoMes(mB).toLowerCase()} × ${nomeDoMes(mA).toLowerCase()}</span></h2>
  <div class="res-grid">
    <div class="card" style="padding:8px 12px">${resultadoDoMes(r)}</div>
    <div class="res-lado">
      <div class="card mini"><div class="q">De onde veio o dinheiro</div>${fontes(r)}</div>
      <div class="card mini"><div class="q">Margem · quanto sobra de cada R$ 100</div>${margem(r)}</div>
    </div>
  </div>
  <div class="duas">
    <div><h2>Contas a pagar <span class="dica">até ${dm(r.contasAte)}</span></h2>${listaContas(r)}</div>
    <div><h2>Despesas por categoria <span class="dica">gasto × limite</span></h2>${listaCategorias(r)}</div>
  </div>
</section>`
}

// ---------------------------------------------------------------------------
// página 3 · daqui para frente
// ---------------------------------------------------------------------------

function cartoesDividas(r: Relatorio): string {
  const vistas = r.dividas.slice(0, 4)
  const cards = vistas
    .map((d) => {
      const total = d.parcelas.length
      const rr = total > 48 ? 3.2 : 4.2, gap = total > 48 ? 2 : 2.6, por = Math.min(total, total > 48 ? 30 : 24), W = 300
      const proxima = d.parcelas.findIndex((p) => p.situacao !== 'paga')
      let s = ''
      d.parcelas.forEach((p, i) => {
        const cx = rr + (i % por) * (2 * rr + gap), cy = rr + 1 + Math.floor(i / por) * (2 * rr + gap)
        if (p.situacao === 'paga') s += `<circle cx="${r1(cx)}" cy="${r1(cy)}" r="${rr}" fill="${C.green}"/>`
        else if (p.situacao === 'atrasada') s += `<circle cx="${r1(cx)}" cy="${r1(cy)}" r="${rr}" fill="${C.red}"/>`
        else if (i === proxima && p.data.slice(0, 7) === r.mes)
          s += `<circle cx="${r1(cx)}" cy="${r1(cy)}" r="${r1(rr - 0.7)}" fill="#fff" stroke="${C.amber}" stroke-width="1.6"/>`
        else s += `<circle cx="${r1(cx)}" cy="${r1(cy)}" r="${rr}" fill="${C.bg2}" stroke="${C.line}"/>`
      })
      const linhas = Math.max(Math.ceil(total / por), 1)
      return `<div class="dv">
      <div class="dv-top"><b>${esc(corta(d.nome, 26))}</b><span>${d.pagas} de ${total} pagas · ${brl(d.valorParcela)}/mês</span></div>
      ${svg(W, linhas * (2 * rr + gap) + 2, s)}
      <div class="dv-nums"><span>Pago <b class="c-green">${brl(d.pago)}</b></span><span>Falta <b>${brl(d.falta)}</b></span><span>Termina <b class="c-brand">${d.termina ? rotuloMes(d.termina.slice(0, 7)) : '—'}</b></span></div>
    </div>`
    })
    .join('')
  const pago = r.dividas.reduce((a, d) => a + d.pago, 0)
  const falta = r.dividas.reduce((a, d) => a + d.falta, 0)
  const p = pago + falta > 0 ? Math.round((pago / (pago + falta)) * 100) : 0
  const resto = r.dividas.length - vistas.length
  return (
    cards +
    (resto > 0 ? `<p class="mais">+ ${resto} ${plural(resto, 'dívida', 'dívidas')} (somadas no total)</p>` : '') +
    `<div class="dv-total">
      <div class="dv-top"><b>Total</b><span>${p}% já pago</span></div>
      <div class="barra2"><span style="width:${p}%"></span></div>
      <div class="dv-nums"><span>Pago <b class="c-green">${brl(pago)}</b></span><span>Falta <b>${brl(falta)}</b></span><span>de <b>${brl(pago + falta)}</b></span></div>
    </div>
    <div class="dv-leg"><i style="background:${C.green}"></i>paga <i style="background:${C.red}"></i>atrasada <i class="anel"></i>vence este mês <i style="background:${C.bg2};border:1px solid ${C.line}"></i>falta</div>`
  )
}

function graficoDevedor(r: Relatorio): string {
  const serie = r.devedor
  const W = 400, H = 178, pl = 30, pr = 6, pt = 18, pb = 22
  const totais = serie.map((m) => m.valores.reduce((a, v) => a + v, 0))
  const passo = passoBonito(Math.max(...totais, 1) / 3)
  const max = Math.max(Math.ceil(Math.max(...totais, 1) / passo) * passo, passo)
  const bw = (W - pl - pr) / serie.length
  const y = (v: number) => pt + (H - pt - pb) * (1 - v / max)
  const xm = (i: number) => pl + i * bw + bw / 2
  const cor = (k: number) => CORES_DIVIDAS[k % CORES_DIVIDAS.length]
  let s = ''
  for (let v = 0; v <= max + 0.5; v += passo)
    s += linha(pl, y(v), W - pr, y(v), `stroke="${C.line}"`) + t(pl - 4, y(v) + 3, curto(v), { fs: 7, c: C.faint, a: 'end' })
  const marcar = new Set([0, Math.round(serie.length / 3), Math.round((serie.length * 2) / 3)])
  let zerou = false
  const pulo = serie.length > 14 ? 2 : 1
  serie.forEach((m, i) => {
    const x = pl + i * bw + bw * 0.16, w = bw * 0.68
    let base = 0
    m.valores.forEach((v, k) => {
      if (v <= 0) return
      s += rect(x, y(base + v), w, y(base) - y(base + v), `fill="${cor(k)}" ${i === 0 ? '' : 'opacity=".9"'}`)
      base += v
    })
    if (base <= 0 && !zerou) {
      zerou = true
      s += `<circle cx="${r1(x + w / 2)}" cy="${r1(y(0) - 7)}" r="6" fill="${C.green}"/>` + t(x + w / 2, y(0) - 4.5, '✓', { fs: 8, c: '#fff', w: 800 })
      s += t(x + w / 2, y(0) - 17, 'sem dívidas', { fs: 7, c: C.green, w: 700, a: i > serie.length - 3 ? 'end' : 'middle' })
    }
    if (marcar.has(i) && base > 0) s += t(x + w / 2, y(base) - 4, curto(base), { fs: 7.5, c: C.ink, w: 700 })
    const ehAno = i === 0 || m.mes.endsWith('-01') || i === serie.length - 1
    if (i % pulo === 0 || i === serie.length - 1)
      s += t(x + w / 2, H - 8, ehAno ? rotuloMes(m.mes) : mesAbrev(m.mes), { fs: serie.length > 14 ? 6.3 : 7, c: i === 0 ? C.ink : C.soft, w: i === 0 ? 700 : 400 })
  })
  s += t(xm(0), y(totais[0]) - 14, 'hoje', { fs: 7.5, c: C.ink, w: 700 })
  // a primeira dívida a zerar
  for (let i = 1; i < serie.length; i++) {
    const k = serie[i].valores.findIndex((v, j) => v <= 0 && serie[i - 1].valores[j] > 0)
    if (k >= 0 && totais[i] > 0) {
      const yy = y(totais[i])
      s += linha(xm(i), yy - 14, xm(i), yy - 24, `stroke="${C.brand2}"`)
      s += t(xm(i), yy - 27, `quitou ${corta(r.dividas[k].nome, 14)}`, { fs: 7, c: C.brand, w: 700 })
      break
    }
  }
  // legenda
  const leg = r.dividas.slice(0, 4)
  let lx = W - pr
  for (let k = leg.length - 1; k >= 0; k--) {
    const rot = corta(leg[k].nome, 14)
    lx -= rot.length * 4.1 + 16
    s += rect(lx, 2, 8, 8, `rx="2" fill="${cor(k)}"`) + t(lx + 11, 9, rot, { fs: 7.5, a: 'start' })
  }
  return svg(W, H, s)
}

function mapaProjecao(r: Relatorio): { resposta: string; grafico: string } {
  const p = r.projecao
  const linhas: { n: string; k: 'entradas' | 'custosFixos' | 'parcelas' | 'gastoVariavel' | 'resultado' | 'saldo'; tom: string; forte?: boolean }[] = [
    { n: 'Entra', k: 'entradas', tom: 'verde' },
    { n: 'Contas fixas', k: 'custosFixos', tom: 'vermelho' },
    { n: 'Parcelas', k: 'parcelas', tom: 'vermelho' },
    { n: 'Dia a dia', k: 'gastoVariavel', tom: 'vermelho' },
    { n: 'Resultado', k: 'resultado', tom: 'divergente', forte: true },
    { n: 'Saldo', k: 'saldo', tom: 'saldo', forte: true },
  ]
  const W = 690, x0 = 82, cw = (W - x0) / p.length, ch = 19, y0 = 14
  const maxPos = Math.max(...p.map((l) => l.resultado), 1)
  const num = (v: number) => (Math.abs(v) >= 100_000 ? curto(v) : fmt(v))
  let s = ''
  p.forEach((l, j) => { s += t(x0 + j * cw + cw / 2, 9, rotuloMes(l.mes), { fs: 7.5, w: 600 }) })
  linhas.forEach((ln, i) => {
    const y = y0 + i * (ch + 2)
    const vals = p.map((l) => l[ln.k])
    const mn = Math.min(...vals), mxv = Math.max(...vals)
    s += t(0, y + 13, ln.n, { fs: 8, a: 'start', c: ln.forte ? C.ink : C.soft, w: ln.forte ? 800 : 500 })
    vals.forEach((v, j) => {
      const f = mxv === mn ? 0.35 : (v - mn) / (mxv - mn)
      let fundo: string, cor = C.ink
      if (ln.tom === 'verde') fundo = mistura('#eef8f1', '#bfe6cc', f)
      else if (ln.tom === 'vermelho') fundo = mistura('#fdf3f2', '#f5c2bd', f)
      else if (ln.tom === 'saldo') {
        if (v < 0) { fundo = '#fde9e7'; cor = C.red }
        else { fundo = mistura('#e6f4f1', '#0f766e', f); cor = f > 0.55 ? '#fff' : C.ink }
      } else {
        const g = Math.min(Math.max(v, 0) / maxPos, 1)
        fundo = v < 0 ? C.red : mistura('#d9f2e1', '#16a34a', g)
        cor = v < 0 || g > 0.75 ? '#fff' : C.ink
      }
      const x = x0 + j * cw
      const estimada = ln.k === 'entradas' && p[j].entradaEstimada
      s += rect(x + 1, y, cw - 2, ch, `rx="4" fill="${fundo}"`)
      s += t(x + cw / 2, y + 13, `${v < -0.5 ? '−' : ''}${num(v)}${estimada ? '*' : ''}`, { fs: 7.6, c: cor, w: ln.forte ? 800 : 500 })
    })
  })
  const negativos = p.filter((l) => l.resultado < 0)
  const queda = quedaDeParcela(r)
  const ultimo = p[p.length - 1]
  const partes = [
    negativos.length === 0
      ? 'Nenhum mês fecha no vermelho'
      : negativos.length === 1
        ? `Só <b class="c-red">${nomeDoMes(negativos[0].mes).toLowerCase()}</b> fecha no vermelho`
        : `<b class="c-red">${negativos.length} meses</b> fecham no vermelho`,
    queda ? `em <b>${nomeDoMes(p[queda.indice + 1].mes).toLowerCase()}</b> as parcelas caem` : '',
    `o saldo chega a <b class="${ultimo.saldo < 0 ? 'c-red' : 'c-brand'}">${brl(ultimo.saldo)}</b>`,
  ].filter(Boolean)
  return { resposta: partes.join(' · '), grafico: svg(W, y0 + linhas.length * (ch + 2), s) }
}

function pagina3(r: Relatorio): string {
  const mapa = mapaProjecao(r)
  const temEstimada = r.projecao.some((l) => l.entradaEstimada)
  return `
<section class="pagina">
  <div class="secao"><span>Detalhes · daqui para frente</span><span>${nomeDoMes(r.mes)} ${r.mes.slice(0, 4)}</span></div>
  <h2>Dívidas <span class="dica">quanto já paguei e como o saldo devedor cai</span></h2>
  ${
    r.dividas.length
      ? `<div class="dv-grid"><div>${cartoesDividas(r)}</div>
          <div class="card" style="padding:8px 10px"><div class="q" style="margin-bottom:2px">Quanto ainda devo, mês a mês</div>${graficoDevedor(r)}</div></div>`
      : vazio('Nenhuma dívida em aberto.')
  }
  <h2>Projeção mês a mês <span class="dica">cor mais forte = valor maior${temEstimada ? ' · * entrada estimada pela média' : ''}</span></h2>
  <div class="card" style="padding:8px 12px"><div class="r" style="margin:0 0 6px">${mapa.resposta}</div>${mapa.grafico}</div>
  <h2 style="margin-top:14px">Como os números são calculados</h2>
  <div class="metodo">
    <div><b>Saldo em conta:</b> ${r.caixa.origemSaldo === 'banco' ? 'informado pelos bancos conectados (sem o cartão).' : 'calculado pelos seus lançamentos.'}</div>
    <div><b>Sobra do mês:</b> saldo + entradas previstas − contas e parcelas do mês${r.caixa.origemSaldo === 'banco' ? ' − fatura' : ''}.</div>
    <div><b>Por dia:</b> o resultado do mês dividido pelos dias que faltam.</div>
    <div><b>Projeção:</b> parte do saldo${r.caixa.origemSaldo === 'banco' ? ' menos a fatura' : ''}; soma entradas previstas (ou a média recebida), fixos, parcelas e a média de gasto dos últimos 3 meses.</div>
  </div>
</section>`
}

// ---------------------------------------------------------------------------
// documento
// ---------------------------------------------------------------------------

const ESTILO = `
  @page { size: A4; margin: 11mm 12mm 9mm; }
  :root { --ink:#0f1720; --soft:#4a5562; --faint:#8b95a1; --line:#e4e8ed; --bg2:#f4f6f8; --brand:#0f766e; --brand-soft:#e3f4f1;
    --red:#dc3b2f; --amber:#d98a0b; --green:#16a34a; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "Segoe UI", system-ui, -apple-system, Roboto, sans-serif; color: var(--ink); font-size: 9.5pt; line-height: 1.35;
    -webkit-print-color-adjust: exact; print-color-adjust: exact; background: #fff; }
  .pagina { page-break-after: always; }
  .pagina:last-child { page-break-after: auto; }
  svg { display: block; }
  svg text { font-family: "Segoe UI", system-ui, -apple-system, Roboto, sans-serif; }
  .num { font-variant-numeric: tabular-nums; }
  .card, .dv, .dv-total, .lc, .lcat { break-inside: avoid; }

  .topo { display: flex; align-items: flex-end; justify-content: space-between; gap: 14px; padding: 10px 14px 9px; border-radius: 12px;
    background: linear-gradient(120deg, #d7efeb 0%, #e9f6f3 55%, #f3faf8 100%); border: 1px solid #c9e6e0; }
  .topo .ident { flex: none; }
  .topo .sup { white-space: nowrap; font-size: 7.5pt; font-weight: 700; color: #5d7f79; text-transform: uppercase; letter-spacing: .8px; }
  .topo h1 { margin: 0 0 4px; font-size: 18pt; letter-spacing: -.6px; font-weight: 800; line-height: 1.05; }
  .topo h1 span { color: var(--brand); }
  .progresso { height: 4px; border-radius: 2px; background: #fff; overflow: hidden; width: 170px; }
  .progresso span { display: block; height: 100%; background: var(--brand); border-radius: 2px; }
  .topo .sub { white-space: nowrap; font-size: 7.5pt; color: #6f8c87; margin-top: 4px; }
  .numeros { display: grid; grid-template-columns: repeat(4, auto); align-items: end; }
  .numeros > div { padding: 0 0 0 12px; margin-left: 12px; border-left: 1px solid #bfdcd6; }
  .numeros > div:first-child { border-left: 0; margin-left: 0; }
  .rot2 { white-space: nowrap; font-size: 7.3pt; font-weight: 700; color: #5d7f79; text-transform: uppercase; letter-spacing: .5px; }
  .numeros .v { white-space: nowrap; font-size: 14pt; font-weight: 800; letter-spacing: -.4px; line-height: 1.15; margin-top: 2px; }
  .numeros .d { white-space: nowrap; font-size: 7.5pt; color: #6f8c87; margin-top: 1px; }
  .c-green { color: var(--green); } .c-red { color: var(--red); } .c-brand { color: var(--brand); }

  .card { border: 1px solid var(--line); border-radius: 12px; padding: 10px 14px; background: #fff; }
  .linha { display: grid; gap: 9px; margin-top: 8px; }
  .l-hero { grid-template-columns: 1.55fr 1fr; }
  .l-trio { grid-template-columns: 1.2fr 1fr 1fr; }

  .status { display: flex; flex-direction: column; gap: 8px; }
  .semaforo { display: flex; align-items: center; gap: 10px; }
  .semaforo .bola { width: 34px; height: 34px; border-radius: 50%; flex: none; display: flex; align-items: center; justify-content: center; color: #fff; font-weight: 800; font-size: 15pt; }
  .semaforo b { font-size: 13pt; letter-spacing: .3px; }
  .semaforo span { display: block; font-size: 8pt; color: var(--soft); }
  .porDia { background: var(--brand-soft); border-radius: 10px; padding: 9px 11px 7px; }
  .porDia .v { font-size: 20pt; font-weight: 800; color: var(--brand); letter-spacing: -.5px; line-height: 1.1; }
  .porDia .v small { font-size: 10pt; font-weight: 600; }
  .porDia .d { font-size: 8pt; color: var(--soft); }
  .acoes { list-style: none; margin: 0; padding: 0; display: grid; gap: 5px; }
  .acoes li { display: flex; align-items: center; gap: 8px; font-size: 8.8pt; }
  .acoes .v { margin-left: auto; font-weight: 700; white-space: nowrap; }
  .acoes .prazo { flex: none; width: 66px; text-align: center; color: #fff; font-size: 6.8pt; font-weight: 800; letter-spacing: .4px; padding: 3px 0; border-radius: 5px; }
  .neg { color: var(--red); }

  .q { font-size: 7.5pt; font-weight: 700; color: var(--faint); text-transform: uppercase; letter-spacing: .6px; }
  .r { font-size: 10.5pt; color: var(--soft); margin: 1px 0 8px; letter-spacing: -.1px; }
  .r b { color: var(--ink); font-weight: 800; }
  .r b.c-brand { color: var(--brand); } .r b.c-red { color: var(--red); } .r b.c-green { color: var(--green); } .r b.c-amber { color: #b97406; }
  .legenda { display: flex; gap: 12px; justify-content: flex-end; font-size: 7pt; color: var(--faint); margin-top: 4px; }
  .legenda i { display: inline-block; width: 9px; height: 9px; border-radius: 3px; margin-right: 4px; vertical-align: -1px; }
  .vazio { margin: 8px 0; font-size: 8.6pt; color: var(--faint); }
  .mais { margin: 4px 2px; font-size: 7.6pt; color: var(--faint); }

  h2 { font-size: 10.5pt; margin: 10px 0 4px; display: flex; align-items: baseline; gap: 8px; break-after: avoid; }
  h2 .dica { font-weight: 400; font-size: 8pt; color: var(--faint); margin-left: auto; }
  .secao { font-size: 8pt; font-weight: 700; letter-spacing: 1px; color: var(--faint); text-transform: uppercase; border-bottom: 2px solid var(--ink); padding-bottom: 4px; margin-bottom: 4px; display: flex; justify-content: space-between; }
  .res-grid { display: grid; grid-template-columns: 1.55fr 1fr; gap: 10px; }
  .res-lado { display: grid; gap: 8px; }
  .card.mini { padding: 7px 12px; }
  .margem { display: flex; align-items: baseline; gap: 8px; margin: 2px 0 3px; }
  .margem b { font-size: 14pt; font-weight: 800; color: var(--brand); letter-spacing: -.3px; }
  .margem b.c-red { color: var(--red); }
  .margem span { font-size: 7.6pt; color: var(--faint); } .margem em { font-style: normal; font-weight: 700; }
  .lc-grupo { display: flex; justify-content: space-between; align-items: baseline; font-size: 7.6pt; font-weight: 700; color: var(--soft); text-transform: uppercase; letter-spacing: .5px; border-bottom: 1.5px solid var(--ink); padding: 4px 2px 3px; margin-top: 2px; }
  .lc-grupo b { font-size: 9pt; color: var(--ink); letter-spacing: 0; }
  .lc { display: grid; grid-template-columns: 30px 1fr 64px 52px; gap: 8px; align-items: center; padding: 3px 2px; border-bottom: 1px solid var(--line); }
  .lc-data { border-radius: 6px; color: #fff; text-align: center; line-height: 1; padding: 3px 0 2px; }
  .lc-data b { display: block; font-size: 10pt; font-weight: 800; } .lc-data span { font-size: 6.3pt; text-transform: uppercase; font-weight: 700; opacity: .9; }
  .lc-desc { line-height: 1.2; min-width: 0; } .lc-desc b { display: block; font-size: 8.6pt; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .lc-desc span { font-size: 7.3pt; white-space: nowrap; }
  .lc-barra, .lcat-barra { position: relative; height: 6px; border-radius: 3px; background: var(--bg2); }
  .lc-barra span, .lcat-barra span { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 3px; opacity: .85; }
  .lc-v, .lcat-v { text-align: right; font-weight: 800; font-size: 9pt; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .lcat { display: grid; grid-template-columns: 74px 1fr 82px 54px; gap: 8px; align-items: center; padding: 4px 2px; border-bottom: 1px solid var(--line); font-size: 8.6pt; }
  .lcat-n { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .lcat-barra { height: 8px; border-radius: 4px; } .lcat-barra span { border-radius: 4px; opacity: 1; }
  .lcat-barra i { position: absolute; top: -3px; bottom: -3px; width: 1.5px; background: var(--ink); }
  .lcat-v small { font-weight: 400; color: var(--faint); font-size: 7.3pt; }
  .lcat.total { border-bottom: 0; border-top: 1.5px solid var(--ink); font-weight: 800; }
  .chip { justify-self: end; font-size: 7.3pt; font-weight: 800; padding: 1px 7px; border-radius: 9px; white-space: nowrap; }
  .chip.neutro { background: var(--bg2); color: var(--faint); font-weight: 600; }
  .duas { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }

  .dv-grid { display: grid; grid-template-columns: 1fr 1.25fr; gap: 12px; align-items: start; }
  .dv, .dv-total { border: 1px solid var(--line); border-radius: 10px; padding: 6px 10px; margin-bottom: 5px; }
  .dv-total { background: var(--bg2); border-color: var(--bg2); }
  .dv-top { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin-bottom: 4px; font-size: 9pt; }
  .dv-top span { font-size: 7.6pt; color: var(--faint); white-space: nowrap; }
  .dv-nums { display: flex; justify-content: space-between; font-size: 7.8pt; color: var(--soft); margin-top: 4px; }
  .dv-nums b { color: var(--ink); } .dv-nums b.c-green { color: var(--green); } .dv-nums b.c-brand { color: var(--brand); }
  .barra2 { height: 8px; border-radius: 4px; background: #fff; overflow: hidden; }
  .barra2 span { display: block; height: 100%; background: var(--green); border-radius: 4px; }
  .dv-leg { font-size: 7pt; color: var(--faint); display: flex; align-items: center; gap: 4px; }
  .dv-leg i { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-left: 6px; }
  .dv-leg i:first-child { margin-left: 0; }
  .dv-leg i.anel { border: 1.6px solid var(--amber); width: 6px; height: 6px; background: #fff; }
  .metodo { display: grid; grid-template-columns: 1fr 1fr; gap: 3px 16px; font-size: 7.6pt; color: var(--soft); }
  .metodo b { color: var(--ink); }

  /* na tela: folhas A4 com uma barra para salvar */
  .barra-acoes { position: sticky; top: 0; z-index: 5; display: flex; justify-content: center; gap: 10px; padding: 10px; background: #1f2933; }
  .barra-acoes button { font: 600 14px system-ui, sans-serif; border: 0; border-radius: 10px; padding: 9px 18px; cursor: pointer; background: #14b8a6; color: #04201d; }
  .barra-acoes button.sec { background: #3a4754; color: #fff; }
  @media screen {
    body { background: #e9edf1; }
    .pagina { width: 210mm; min-height: 297mm; margin: 14px auto; padding: 11mm 12mm 9mm; background: #fff; box-shadow: 0 2px 14px rgba(15,23,32,.12); }
  }
  @media print { .barra-acoes { display: none; } }
`

export function relatorioHtml(r: Relatorio): string {
  const titulo = `Relatório financeiro - ${nomeDoMes(r.mes)} ${r.mes.slice(0, 4)}`
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=840">
<title>${esc(titulo)}</title>
<style>${ESTILO}</style>
</head>
<body>
<div class="barra-acoes"><button onclick="window.print()">Salvar em PDF / imprimir</button><button class="sec" onclick="window.close()">Fechar</button></div>
${pagina1(r)}
${pagina2(r)}
${pagina3(r)}
<script>window.addEventListener('load', function () { setTimeout(function () { window.print() }, 400) })</script>
</body>
</html>`
}

/** Abre o relatório numa aba nova, já pedindo para imprimir (dá para salvar como PDF). */
export function abrirRelatorio(html: string): boolean {
  const janela = window.open('', '_blank')
  if (!janela) return false
  janela.document.open()
  janela.document.write(html)
  janela.document.close()
  return true
}
