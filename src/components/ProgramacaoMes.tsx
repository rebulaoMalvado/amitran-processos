import { useEffect, useMemo, useRef, useState } from 'react'
import { addDays, toYMD } from '../lib/prazos'
import { TIPOS } from '../lib/programacao'
import type { Programacao } from '../lib/types'
import { Icon } from './Icon'

const DOW = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

// Placa -> as 3 letras ("KAH3812" -> "KAH", "GKM0C87" -> "GKM"); apelido curto fica como está.
export function curto(label: string): string {
  if (/^[A-Za-z]{3}\d[A-Za-z0-9]\d{2}$/.test(label)) return label.slice(0, 3).toUpperCase()
  return label.length > 7 ? label.slice(0, 7) : label
}

const ALTURA_CHIP = 22 // chip (20px) + respiro
const ALTURA_TOPO = 28 // número do dia

// Calendário do mês: cada dia mostra o que está programado (tipo · cliente · caminhão).
// Clicar no dia abre o detalhe; clicar numa atividade abre para editar.
export function ProgramacaoMes({
  mes,
  eventos,
  conflitos,
  selecionado,
  ocultarVeiculo = false,
  labelCaminhao,
  onDia,
  onAbrir,
}: {
  mes: string // YYYY-MM-01
  eventos: Programacao[] // já filtrados
  conflitos: Map<string, string[]>
  selecionado: string | null
  ocultarVeiculo?: boolean // já filtrado por um caminhão: a etiqueta dele seria repetição
  labelCaminhao: (id: string) => string
  onDia: (ymd: string) => void
  onAbrir: (e: Programacao) => void
}) {
  const hoje = toYMD(new Date())
  const corpo = useRef<HTMLDivElement>(null)
  const [alturaCorpo, setAlturaCorpo] = useState(0)

  // Dias exibidos: do domingo anterior ao 1º até o sábado seguinte ao último dia.
  const { celulas, semanas, mesNum } = useMemo(() => {
    const [y, m] = mes.split('-').map(Number)
    const primeiro = new Date(y, m - 1, 1)
    const ultimoDia = new Date(y, m, 0).getDate()
    const semanas = Math.ceil((primeiro.getDay() + ultimoDia) / 7)
    const inicio = addDays(mes, -primeiro.getDay())
    return {
      celulas: Array.from({ length: semanas * 7 }, (_, i) => addDays(inicio, i)),
      semanas,
      mesNum: m,
    }
  }, [mes])

  useEffect(() => {
    const el = corpo.current
    if (!el) return
    const medir = () => setAlturaCorpo(el.clientHeight)
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Quantas atividades cabem por dia, conforme a altura disponível.
  const maxChips = Math.max(1, Math.floor((alturaCorpo / semanas - ALTURA_TOPO) / ALTURA_CHIP))

  const porDia = useMemo(() => {
    const m = new Map<string, Programacao[]>()
    for (const e of eventos) m.set(e.data, [...(m.get(e.data) ?? []), e])
    return m
  }, [eventos])

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      <div className="grid flex-none grid-cols-7 border-b border-border">
        {DOW.map((d) => (
          <div
            key={d}
            className="py-2 text-center text-[10.5px] font-semibold uppercase tracking-wide text-muted-2"
          >
            {d}
          </div>
        ))}
      </div>
      <div
        ref={corpo}
        className="grid min-h-0 flex-1 grid-cols-7"
        style={{ gridTemplateRows: `repeat(${semanas}, minmax(0, 1fr))` }}
      >
        {celulas.map((ymd, i) => {
          const lista = porDia.get(ymd) ?? []
          const noMes = Number(ymd.slice(5, 7)) === mesNum
          const fimDeSemana = i % 7 === 0 || i % 7 === 6
          const sel = ymd === selecionado
          const excedente = lista.length > maxChips
          const visiveis = excedente ? lista.slice(0, Math.max(0, maxChips - 1)) : lista
          const resto = lista.length - visiveis.length
          return (
            <div
              key={ymd}
              onClick={() => onDia(ymd)}
              className={
                'flex min-h-0 cursor-pointer flex-col overflow-hidden border-b border-r border-border p-1 transition-colors hover:bg-[#F5F8FF] ' +
                (fimDeSemana ? 'bg-[#FAFBFC] ' : '') +
                (sel ? 'bg-primary-weak ring-2 ring-inset ring-primary ' : '') +
                (i % 7 === 6 ? 'border-r-0 ' : '') +
                (i >= celulas.length - 7 ? 'border-b-0 ' : '')
              }
            >
              <div className="mb-0.5 flex flex-none items-center px-0.5">
                <span
                  className={
                    'grid h-[22px] min-w-[22px] place-items-center rounded-full px-1 text-[12px] font-semibold ' +
                    (ymd === hoje
                      ? 'bg-primary text-white'
                      : noMes
                        ? 'text-text'
                        : 'text-muted-2 opacity-60')
                  }
                >
                  {Number(ymd.slice(8, 10))}
                </span>
              </div>
              <div className={'flex min-h-0 flex-col gap-0.5 ' + (noMes ? '' : 'opacity-50')}>
                {visiveis.map((e) => {
                  const t = TIPOS[e.tipo]
                  const c = conflitos.get(e.id)
                  const cancelado = e.status === 'cancelado'
                  const veic = ocultarVeiculo ? '' : e.terceiro ? 'terc.' : e.caminhao_id ? curto(labelCaminhao(e.caminhao_id)) : ''
                  return (
                    <button
                      key={e.id}
                      onClick={(ev) => {
                        ev.stopPropagation()
                        onAbrir(e)
                      }}
                      title={[
                        `${t.label}${e.cliente ? ' · ' + e.cliente : ''}`,
                        e.local,
                        ...(c ?? []).map((m) => '⚠ ' + m),
                      ]
                        .filter(Boolean)
                        .join('\n')}
                      style={{ background: t.bg, color: t.fg, borderColor: c ? '#EF4444' : t.border }}
                      className={
                        'flex h-[20px] w-full flex-none items-center gap-1 rounded border px-1 text-left text-[11px] leading-none hover:brightness-95 ' +
                        (c ? 'ring-1 ring-[#EF4444] ' : '') +
                        (cancelado ? 'opacity-50 line-through ' : '')
                      }
                    >
                      {c && <Icon name="alert" className="h-3 w-3 flex-none text-[#b91c1c]" />}
                      {e.status === 'feito' && <Icon name="check" className="h-3 w-3 flex-none [stroke-width:3]" />}
                      <span className="min-w-0 flex-1 truncate">
                        <b className="font-semibold">{t.label}</b>
                        {e.cliente ? <span className="text-text"> {e.cliente}</span> : null}
                      </span>
                      {veic && (
                        <span className="flex-none rounded bg-white/70 px-1 py-px text-[10px] font-semibold">
                          {veic}
                        </span>
                      )}
                    </button>
                  )
                })}
                {resto > 0 && (
                  <span className="px-1 text-[10.5px] font-semibold text-primary">+{resto} mais</span>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
