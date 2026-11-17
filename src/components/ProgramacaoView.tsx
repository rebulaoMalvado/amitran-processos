import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { nomeCaminhao, nomePessoa, useProgramacao, type UseProgramacao } from '../hooks/useProgramacao'
import { fmtDay } from '../lib/format'
import { addDays, toYMD } from '../lib/prazos'
import { grupoPessoa, matchFiltro, norm, TIPOS } from '../lib/programacao'
import type { DealProg, Programacao } from '../lib/types'
import { Icon } from './Icon'
import { ProgramacaoDia } from './ProgramacaoDia'
import { ProgramacaoDrawer } from './ProgramacaoDrawer'
import { ProgramacaoMes } from './ProgramacaoMes'
import { ProgramacaoPorMudanca } from './ProgramacaoPorMudanca'
import { RoteiroDrawer } from './RoteiroDrawer'
import { useToast } from './Toast'

type Aba = 'calendario' | 'caminhoes' | 'equipe' | 'mudancas'

const MESES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
]

interface TelaProps {
  dealParaProgramar?: string | null // vindo do botão "Programar" do Processos
  onDealConsumido?: () => void
}

// Container: dados (hook) + sessão + avisos. A tela em si é `ProgramacaoTela`.
export function ProgramacaoView(props: TelaProps) {
  const { session } = useAuth()
  const toast = useToast()
  const prog = useProgramacao(session?.user.id ?? null, toast)
  return <ProgramacaoTela prog={prog} toast={toast} {...props} />
}

interface Opcao {
  v: string // valor do filtro
  label: string
  n: number // atividades no mês
  grupo: string
  dica?: string
}

export function ProgramacaoTela({
  prog,
  toast,
  dealParaProgramar = null,
  onDealConsumido,
}: TelaProps & { prog: UseProgramacao; toast: (m: string) => void }) {
  const { eventos, caminhoes, pessoas, deals, aProgramar, conflitos, labelCaminhao, labelPessoa } = prog

  const [aba, setAba] = useState<Aba>('calendario')
  // Mês exibido (dia 1) e dia aberto no detalhe.
  const [mes, setMes] = useState(() => toYMD(new Date()).slice(0, 8) + '01')
  const [diaSel, setDiaSel] = useState<string | null>(null)
  // Cada aba de calendário lembra a sua escolha (caminhão / pessoa).
  const [filtroCam, setFiltroCam] = useState('todos')
  const [filtroEq, setFiltroEq] = useState('todos')
  const [drawer, setDrawer] = useState<
    { evento: Programacao | null; inicial?: Partial<Programacao> } | null
  >(null)
  // false = fechado; { deal } = aberto (deal null = em branco)
  const [roteiro, setRoteiro] = useState<false | { deal: DealProg | null }>(false)
  const [verTodas, setVerTodas] = useState(false)
  const [verConflitos, setVerConflitos] = useState(false)

  // Chegou do Processos com um deal escolhido: abre o roteiro já preenchido
  // (ou, se essa mudança já foi programada, vai direto para a linha do tempo dela).
  useEffect(() => {
    if (!dealParaProgramar || prog.loading) return
    const d = deals.find((x) => x.id === dealParaProgramar)
    if (d) {
      if (aProgramar.some((x) => x.id === d.id)) setRoteiro({ deal: d })
      else {
        setAba('mudancas')
        toast(`${d.nome} já tem programação — veja a linha do tempo.`)
      }
    }
    onDealConsumido?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dealParaProgramar, prog.loading])

  const hoje = toYMD(new Date())
  const mesFim = toYMD(new Date(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0))

  // Faixa "sem programação": só o que ainda vai acontecer (previsão de hoje em diante
  // ou sem data). O que já passou não entra — não há o que programar.
  const pendentes = useMemo(
    () => aProgramar.filter((d) => !d.data_mudanca || d.data_mudanca >= hoje),
    [aProgramar, hoje],
  )

  // ---- escolha de caminhão / pessoa (barra acima do calendário) ----
  const noMes = useMemo(
    () => eventos.filter((e) => e.data >= mes && e.data <= mesFim && e.status !== 'cancelado'),
    [eventos, mes, mesFim],
  )
  const contar = (f: string) => noMes.filter((e) => matchFiltro(e, f)).length

  // Chapas freelancer que aparecem no mês exibido (chave normalizada -> nome digitado).
  const chapasMes = useMemo(() => {
    const m = new Map<string, string>()
    for (const e of noMes) for (const n of e.freelancers) if (!m.has(norm(n))) m.set(norm(n), n)
    return [...m].sort((a, b) => a[1].localeCompare(b[1]))
  }, [noMes])

  const opcoesCaminhao: Opcao[] = [
    { v: 'todos', label: 'Todos', n: noMes.length, grupo: 'a' },
    ...caminhoes.map((c) => ({
      v: 'c:' + c.id,
      label: nomeCaminhao(c),
      n: contar('c:' + c.id),
      grupo: 'b',
      dica: [c.apelido, c.modelo].filter(Boolean).join(' · ') || undefined,
    })),
    { v: 'terc', label: 'Terceiros', n: contar('terc'), grupo: 'c' },
    ...(contar('sem') > 0 ? [{ v: 'sem', label: 'Sem caminhão', n: contar('sem'), grupo: 'c' }] : []),
  ]
  const opcoesEquipe: Opcao[] = [
    { v: 'todos', label: 'Todos', n: noMes.length, grupo: 'a' },
    ...pessoas.map((p) => ({
      v: 'p:' + p.id,
      label: nomePessoa(p),
      n: contar('p:' + p.id),
      grupo: grupoPessoa(p.funcao),
      dica: p.funcao ?? undefined,
    })),
    ...chapasMes.map(([k, nome]) => ({
      v: 'f:' + k,
      label: nome,
      n: contar('f:' + k),
      grupo: 'chapa',
      dica: 'chapa freelancer',
    })),
    ...(contar('semeq') > 0 ? [{ v: 'semeq', label: 'Sem equipe', n: contar('semeq'), grupo: 'z' }] : []),
  ]

  // Se o chapa escolhido não existe no mês que se abriu, volta para "Todos".
  useEffect(() => {
    if (filtroEq.startsWith('f:') && !chapasMes.some(([k]) => 'f:' + k === filtroEq)) setFiltroEq('todos')
  }, [chapasMes, filtroEq])

  const filtro = aba === 'caminhoes' ? filtroCam : aba === 'equipe' ? filtroEq : 'todos'
  const eventosFiltrados = useMemo(() => eventos.filter((e) => matchFiltro(e, filtro)), [eventos, filtro])

  // ---- resumo do mês ----
  const naJanela = useMemo(
    () =>
      eventosFiltrados.filter((e) => e.data >= mes && e.data <= mesFim && e.status !== 'cancelado'),
    [eventosFiltrados, mes, mesFim],
  )
  const conflitosJanela = useMemo(
    () => naJanela.filter((e) => conflitos.has(e.id)).sort((a, b) => a.data.localeCompare(b.data)),
    [naJanela, conflitos],
  )
  const emUsoHoje = useMemo(() => {
    const ids = new Set(
      eventos.filter((e) => e.data === hoje && e.status !== 'cancelado' && e.caminhao_id).map((e) => e.caminhao_id),
    )
    return ids.size
  }, [eventos, hoje])

  // ---- ações ----
  function mudarMes(delta: number) {
    const d = new Date(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)) - 1 + delta, 1)
    setMes(toYMD(d))
  }

  // Nova atividade num dia, já com a escolha ativa aplicada (caminhão / pessoa / chapa).
  function novoNoDia(data: string) {
    const inicial: Partial<Programacao> = { data }
    if (filtro === 'terc') inicial.terceiro = true
    else if (filtro.startsWith('c:')) inicial.caminhao_id = filtro.slice(2)
    else if (filtro.startsWith('p:')) inicial.equipe = [filtro.slice(2)]
    else if (filtro.startsWith('f:')) {
      const nome = chapasMes.find(([k]) => 'f:' + k === filtro)?.[1]
      if (nome) inicial.freelancers = [nome]
    }
    setDrawer({ evento: null, inicial })
  }

  function novaEtapaDe(ultima: Programacao) {
    setDrawer({
      evento: null,
      inicial: {
        data: addDays(ultima.data, 1),
        deal_id: ultima.deal_id,
        cliente: ultima.cliente,
        caminhao_id: ultima.caminhao_id,
        terceiro: ultima.terceiro,
        equipe: ultima.equipe,
        freelancers: ultima.freelancers,
        tipo: 'outro',
      },
    })
  }

  const tabBtn = (on: boolean) =>
    'px-3 py-2 text-[12.5px] font-medium ' + (on ? 'bg-primary text-white' : 'bg-card text-muted')

  const emCalendario = aba !== 'mudancas'
  const opcoes = aba === 'caminhoes' ? opcoesCaminhao : aba === 'equipe' ? opcoesEquipe : null

  return (
    <main className="flex min-w-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b border-border bg-bg px-6 py-4">
        <div>
          <div className="text-[19px] font-bold tracking-tight">Programação</div>
          <div className="mt-px text-[12.5px] text-muted">
            {prog.loading ? 'Carregando…' : `Onde cada caminhão e cada pessoa está, dia a dia`}
          </div>
        </div>
        <div className="flex-1" />
        <div className="flex overflow-hidden rounded-[9px] border border-border-2">
          <button onClick={() => setAba('calendario')} className={tabBtn(aba === 'calendario')}>
            Calendário
          </button>
          <button onClick={() => setAba('caminhoes')} className={tabBtn(aba === 'caminhoes') + ' border-l border-border-2'}>
            Caminhões
          </button>
          <button onClick={() => setAba('equipe')} className={tabBtn(aba === 'equipe') + ' border-l border-border-2'}>
            Equipe
          </button>
          <button onClick={() => setAba('mudancas')} className={tabBtn(aba === 'mudancas') + ' border-l border-border-2'}>
            Por mudança
          </button>
        </div>
        <button
          onClick={() => setDrawer({ evento: null, inicial: { data: hoje } })}
          className="flex items-center gap-1.5 rounded-[9px] border border-border-2 bg-card px-3.5 py-2.5 text-[13.5px] font-semibold text-muted shadow-sm hover:bg-[#F3F5F8]"
        >
          <Icon name="plus" className="h-4 w-4 [stroke-width:2.4]" />
          Atividade
        </button>
        <button
          onClick={() => setRoteiro({ deal: null })}
          className="flex items-center gap-1.5 rounded-[9px] bg-primary px-3.5 py-2.5 text-[13.5px] font-semibold text-white shadow-sm hover:bg-primary-hover"
        >
          <Icon name="route" className="h-4 w-4" />
          Programar mudança
        </button>
      </header>

      <div
        className={
          'flex min-h-0 flex-1 flex-col px-6 pb-4 pt-4 ' + (emCalendario ? 'overflow-hidden' : 'overflow-y-auto')
        }
      >
        {prog.error ? (
          <div className="rounded-xl border border-[#F6D3D0] bg-[#FCEBEA] p-4 text-[13px] text-[#b91c1c]">
            Erro ao carregar a programação: {prog.error}
            <div className="mt-1 text-[12px] opacity-80">
              Se a tabela ainda não existe no banco, falta aplicar a migration create_programacao.
            </div>
          </div>
        ) : (
          <>
            {pendentes.length > 0 && (
              <section className="mb-3 flex-none rounded-lg border border-[#F6E0A6] bg-[#FEF6E3] px-3 py-2">
                <div className="flex items-start gap-2.5">
                  <div className="flex flex-none items-center gap-1.5 whitespace-nowrap pt-1 text-[12.5px] font-semibold text-[#92610a]">
                    <Icon name="alert" className="h-4 w-4" />
                    {pendentes.length} sem programação
                  </div>
                  <div
                    className={
                      'flex min-w-0 flex-1 gap-1.5 ' +
                      (verTodas ? 'max-h-[120px] flex-wrap overflow-y-auto' : 'overflow-x-auto')
                    }
                  >
                    {(verTodas ? pendentes : pendentes.slice(0, 12)).map((d) => (
                      <div
                        key={d.id}
                        title={`${d.origem || '—'} → ${d.destino || '—'}`}
                        className="flex flex-none items-center gap-2 rounded-lg border border-border bg-card py-1 pl-2.5 pr-1 text-[12px] shadow-sm"
                      >
                        <span className="max-w-[160px] truncate font-semibold">{d.nome}</span>
                        <span className="text-muted-2">{fmtDay(d.data_mudanca)}</span>
                        {d.parceiro?.trim() && (
                          <span
                            title={`Terceiro · ${d.parceiro}`}
                            className="rounded bg-[#FEF6E3] px-1 text-[10px] font-semibold text-[#92610a]"
                          >
                            terc.
                          </span>
                        )}
                        <button
                          onClick={() => setRoteiro({ deal: d })}
                          className="rounded-md bg-primary px-2 py-1 text-[11.5px] font-semibold text-white hover:bg-primary-hover"
                        >
                          Programar
                        </button>
                      </div>
                    ))}
                  </div>
                  {pendentes.length > 3 && (
                    <button
                      onClick={() => setVerTodas((v) => !v)}
                      className="flex-none whitespace-nowrap pt-1 text-[12px] font-medium text-[#92610a] underline"
                    >
                      {verTodas ? 'recolher' : 'ver todas'}
                    </button>
                  )}
                </div>
              </section>
            )}

            {emCalendario && (
              <>
                <div className="mb-2.5 flex flex-none flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => mudarMes(-1)}
                      className="grid h-8 w-8 place-items-center rounded-lg border border-border-2 bg-card text-muted hover:bg-[#F3F5F8]"
                    >
                      <Icon name="arrow" className="h-4 w-4 rotate-180" />
                    </button>
                    <button
                      onClick={() => mudarMes(1)}
                      className="grid h-8 w-8 place-items-center rounded-lg border border-border-2 bg-card text-muted hover:bg-[#F3F5F8]"
                    >
                      <Icon name="arrow" className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => setMes(hoje.slice(0, 8) + '01')}
                      className="rounded-lg border border-border-2 bg-card px-2.5 py-1.5 text-[12px] font-medium text-muted hover:bg-[#F3F5F8]"
                    >
                      Hoje
                    </button>
                  </div>
                  <div className="min-w-[150px] text-[16px] font-bold tracking-tight">
                    {MESES[Number(mes.slice(5, 7)) - 1]} de {mes.slice(0, 4)}
                  </div>
                  <div className="ml-1 flex flex-wrap items-center gap-1.5 text-[11.5px] font-medium">
                    <span className="rounded-full border border-border bg-card px-2.5 py-1 text-muted">
                      {naJanela.length} atividades no mês
                    </span>
                    <span className="rounded-full border border-border bg-card px-2.5 py-1 text-muted">
                      {emUsoHoje}/{caminhoes.length} caminhões na rua hoje
                    </span>
                    {conflitosJanela.length > 0 && (
                      <button
                        onClick={() => setVerConflitos((v) => !v)}
                        className="flex items-center gap-1 rounded-full border border-[#F6D3D0] bg-[#FCEBEA] px-2.5 py-1 text-[#b91c1c] hover:brightness-95"
                      >
                        <Icon name="alert" className="h-3 w-3" />
                        {conflitosJanela.length} {conflitosJanela.length === 1 ? 'conflito' : 'conflitos'}
                        <span className="opacity-70">{verConflitos ? '▲' : '▼'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {opcoes && (
                  <div className="mb-2.5 flex flex-none flex-wrap items-center gap-1.5">
                    {opcoes.map((o, i) => {
                      const on = o.v === filtro
                      return (
                        <span key={o.v} className="flex items-center gap-1.5">
                          {i > 0 && o.grupo !== opcoes[i - 1].grupo && (
                            <span className="mx-1 h-5 w-px bg-border-2" />
                          )}
                          <button
                            onClick={() => (aba === 'caminhoes' ? setFiltroCam(o.v) : setFiltroEq(o.v))}
                            title={o.dica}
                            className={
                              'flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12.5px] font-medium ' +
                              (on
                                ? 'border-primary bg-primary text-white'
                                : o.grupo === 'chapa'
                                  ? 'border-dashed border-[#F6E0A6] bg-[#FEF6E3] text-[#92610a] hover:brightness-95'
                                  : 'border-border-2 bg-card text-muted hover:bg-[#F3F5F8]')
                            }
                          >
                            {o.label}
                            <span
                              className={
                                'rounded-full px-1.5 text-[10.5px] font-semibold ' +
                                (on ? 'bg-white/25 text-white' : 'bg-[#F1F3F6] text-muted-2')
                              }
                            >
                              {o.n}
                            </span>
                          </button>
                        </span>
                      )
                    })}
                  </div>
                )}

                {conflitosJanela.length > 0 && verConflitos && (
                  <div className="mb-2.5 max-h-[96px] flex-none overflow-y-auto rounded-lg border border-[#F6D3D0] bg-[#FCEBEA] px-3 py-2 text-[12px] text-[#b91c1c]">
                    {conflitosJanela.map((e) => (
                      <button
                        key={e.id}
                        onClick={() => setDrawer({ evento: e })}
                        className="block w-full text-left hover:underline"
                      >
                        {fmtDay(e.data)} · {TIPOS[e.tipo].label}
                        {e.cliente ? ` · ${e.cliente}` : ''} — {conflitos.get(e.id)?.[0]}
                      </button>
                    ))}
                  </div>
                )}

                <ProgramacaoMes
                  mes={mes}
                  eventos={eventosFiltrados}
                  conflitos={conflitos}
                  selecionado={diaSel}
                  ocultarVeiculo={filtro.startsWith('c:') || filtro === 'terc'}
                  labelCaminhao={labelCaminhao}
                  onDia={setDiaSel}
                  onAbrir={(e) => setDrawer({ evento: e })}
                />
                <Legenda />
              </>
            )}

            {aba === 'mudancas' && (
              <ProgramacaoPorMudanca
                eventos={eventos}
                conflitos={conflitos}
                labelCaminhao={labelCaminhao}
                labelPessoa={labelPessoa}
                onAbrir={(e) => setDrawer({ evento: e })}
                onNovaEtapa={novaEtapaDe}
              />
            )}
          </>
        )}
      </div>

      {diaSel && (
        <ProgramacaoDia
          data={diaSel}
          eventos={eventos}
          caminhoes={caminhoes}
          pessoas={pessoas}
          conflitos={conflitos}
          labelCaminhao={labelCaminhao}
          labelPessoa={labelPessoa}
          onClose={() => setDiaSel(null)}
          onAbrir={(e) => setDrawer({ evento: e })}
          onNovo={() => novoNoDia(diaSel)}
        />
      )}

      {drawer && (
        <ProgramacaoDrawer
          key={drawer.evento?.id ?? 'novo'}
          evento={drawer.evento}
          inicial={drawer.inicial}
          eventos={eventos}
          deals={deals}
          caminhoes={caminhoes}
          pessoas={pessoas}
          labelCaminhao={labelCaminhao}
          labelPessoa={labelPessoa}
          onClose={() => setDrawer(null)}
          onSave={async (row) => {
            const ev = drawer.evento
            const ok = ev ? await prog.edit(ev.id, row) : await prog.add([row])
            if (ok) {
              toast(ev ? 'Atividade atualizada.' : 'Atividade programada.')
              setDrawer(null)
            }
          }}
          onDelete={
            drawer.evento
              ? async () => {
                  await prog.remove([drawer.evento!.id])
                  toast('Atividade excluída.')
                  setDrawer(null)
                }
              : undefined
          }
        />
      )}

      {roteiro && (
        <RoteiroDrawer
          key={roteiro.deal?.id ?? 'novo'}
          dealInicial={roteiro.deal}
          eventos={eventos}
          deals={deals}
          caminhoes={caminhoes}
          pessoas={pessoas}
          labelCaminhao={labelCaminhao}
          labelPessoa={labelPessoa}
          onClose={() => setRoteiro(false)}
          onSave={async (rows) => {
            const ok = await prog.add(rows)
            if (ok) {
              toast(`${rows.length} ${rows.length === 1 ? 'dia programado' : 'dias programados'}.`)
              setRoteiro(false)
              // Leva o calendário para o mês do 1º dia da mudança recém-criada.
              const primeiro = rows.map((r) => r.data).sort()[0]
              if (primeiro) setMes(primeiro.slice(0, 8) + '01')
            }
          }}
        />
      )}
    </main>
  )
}

function Legenda() {
  return (
    <div className="mt-2 flex flex-none flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
      {Object.values(TIPOS).map((t) => (
        <span key={t.key} className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm border" style={{ background: t.bg, borderColor: t.fg }} />
          {t.label}
        </span>
      ))}
      <span className="inline-flex items-center gap-1.5">
        <Icon name="check" className="h-3 w-3 [stroke-width:3]" /> feito
      </span>
      <span className="inline-flex items-center gap-1.5 text-[#b91c1c]">
        <Icon name="alert" className="h-3 w-3" /> conflito
      </span>
    </div>
  )
}
