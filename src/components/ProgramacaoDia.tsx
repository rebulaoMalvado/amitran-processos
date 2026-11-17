import { useMemo } from 'react'
import { nomeCaminhao, nomePessoa } from '../hooks/useProgramacao'
import { nomesEquipe, TIPOS } from '../lib/programacao'
import type { Caminhao, Colaborador, Programacao } from '../lib/types'
import { Icon } from './Icon'

const DIA_SEMANA = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']

// Detalhe de um dia: o que cada caminhão faz, quem está livre e botão para programar.
export function ProgramacaoDia({
  data,
  eventos,
  caminhoes,
  pessoas,
  conflitos,
  labelCaminhao,
  labelPessoa,
  onClose,
  onAbrir,
  onNovo,
}: {
  data: string
  eventos: Programacao[] // todos (o detalhe ignora o filtro do calendário)
  caminhoes: Caminhao[]
  pessoas: Colaborador[]
  conflitos: Map<string, string[]>
  labelCaminhao: (id: string) => string
  labelPessoa: (id: string) => string
  onClose: () => void
  onAbrir: (e: Programacao) => void
  onNovo: () => void
}) {
  const doDia = useMemo(() => eventos.filter((e) => e.data === data), [eventos, data])

  // Agrupa por quem executa: cada caminhão, terceiros e "sem caminhão".
  const grupos = useMemo(() => {
    const m = new Map<string, { titulo: string; lista: Programacao[] }>()
    const push = (k: string, titulo: string, e: Programacao) => {
      const g = m.get(k) ?? { titulo, lista: [] }
      g.lista.push(e)
      m.set(k, g)
    }
    for (const e of doDia) {
      if (e.terceiro) push('~t', 'Terceiros', e)
      else if (e.caminhao_id) push('c' + e.caminhao_id, labelCaminhao(e.caminhao_id), e)
      else push('~s', 'Sem caminhão', e)
    }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([, g]) => g)
  }, [doDia, labelCaminhao])

  const ativos = doDia.filter((e) => e.status !== 'cancelado')
  const caminhoesLivres = caminhoes.filter((c) => !ativos.some((e) => e.caminhao_id === c.id))
  const pessoasLivres = pessoas.filter(
    (p) => !ativos.some((e) => e.equipe.includes(p.id)),
  )

  const dt = new Date(data + 'T00:00:00')
  const titulo = `${DIA_SEMANA[dt.getDay()]}, ${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`

  return (
    <>
      <div onClick={onClose} className="fixed inset-0 z-[70] bg-[rgba(15,23,42,0.35)] backdrop-blur-[1px]" />
      <aside className="fixed right-0 top-0 z-[75] flex h-screen w-[min(460px,96vw)] flex-col border-l border-border bg-card shadow-lg">
        <div className="flex items-center gap-2.5 border-b border-border px-5 py-4">
          <div>
            <div className="text-[17px] font-bold tracking-tight first-letter:uppercase">{titulo}</div>
            <div className="text-[12px] text-muted">
              {ativos.length} {ativos.length === 1 ? 'atividade' : 'atividades'}
            </div>
          </div>
          <button
            onClick={onClose}
            className="ml-auto grid h-8 w-8 place-items-center rounded-[9px] border border-border bg-card text-muted hover:bg-[#F3F5F8]"
          >
            <Icon name="x" className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {grupos.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border-2 p-6 text-center text-[13px] text-muted-2">
              Nada programado neste dia.
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {grupos.map((g) => (
                <section key={g.titulo}>
                  <div className="mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-muted-2">
                    <Icon name="truck" className="h-3.5 w-3.5" />
                    {g.titulo}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {g.lista.map((e) => {
                      const t = TIPOS[e.tipo]
                      const c = conflitos.get(e.id)
                      const equipe = nomesEquipe(e, labelPessoa)
                      return (
                        <button
                          key={e.id}
                          onClick={() => onAbrir(e)}
                          style={{ background: t.bg, color: t.fg, borderColor: c ? '#EF4444' : t.border }}
                          className={
                            'w-full rounded-[10px] border px-3 py-2 text-left hover:brightness-95 ' +
                            (e.status === 'cancelado' ? 'opacity-50 ' : '')
                          }
                        >
                          <div className="flex items-center gap-1.5 text-[12.5px] font-bold">
                            {c && <Icon name="alert" className="h-3.5 w-3.5 text-[#b91c1c]" />}
                            {e.status === 'feito' && <Icon name="check" className="h-3.5 w-3.5 [stroke-width:3]" />}
                            <span className={e.status === 'cancelado' ? 'line-through' : ''}>{t.label}</span>
                            {e.cliente && <span className="font-semibold text-text">· {e.cliente}</span>}
                          </div>
                          {e.local && <div className="mt-0.5 text-[12px] text-text">{e.local}</div>}
                          {equipe.length > 0 && (
                            <div className="mt-0.5 flex items-center gap-1 text-[11.5px] opacity-80">
                              <Icon name="users" className="h-3 w-3 flex-none" />
                              <span>{equipe.join(', ')}</span>
                            </div>
                          )}
                          {c?.map((m) => (
                            <div key={m} className="mt-1 text-[11.5px] font-medium text-[#b91c1c]">
                              ⚠ {m}
                            </div>
                          ))}
                        </button>
                      )
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}

          <div className="mt-5 rounded-xl border border-border bg-[#F9FAFB] p-3 text-[12px] text-muted">
            <div>
              <b className="font-semibold text-text">Caminhões livres:</b>{' '}
              {caminhoesLivres.length ? caminhoesLivres.map(nomeCaminhao).join(', ') : 'nenhum'}
            </div>
            <div className="mt-1">
              <b className="font-semibold text-text">Equipe sem escala:</b>{' '}
              {pessoasLivres.length ? pessoasLivres.map(nomePessoa).join(', ') : 'ninguém'}
            </div>
          </div>
        </div>

        <div className="border-t border-border px-5 py-3.5">
          <button
            onClick={onNovo}
            className="flex w-full items-center justify-center gap-1.5 rounded-[9px] bg-primary py-2.5 text-[13.5px] font-semibold text-white shadow-sm hover:bg-primary-hover"
          >
            <Icon name="plus" className="h-4 w-4 [stroke-width:2.4]" />
            Programar neste dia
          </button>
        </div>
      </aside>
    </>
  )
}
