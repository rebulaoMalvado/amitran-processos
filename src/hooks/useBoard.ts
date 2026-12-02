import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ABAS, ALL_FIELDS, COL_ORDER, NEXT } from '../lib/board'
import { loadBoard, saveInstallment, saveProcesso } from '../lib/api'
import { missingRequired } from '../lib/fields'
import { brl, fmtDay, nowISO } from '../lib/format'
import type {
  BoardItem,
  FieldEntry,
  Installment,
  LogEntry,
  ObsNote,
  Processo,
  ProcessoStatus,
} from '../lib/types'

// Chave da thread de atualizações do aviso de vencimento (guardada em obs).
export const VENC_THREAD_KEY = 'ac_venc_updates'

interface UseBoard {
  items: BoardItem[]
  loading: boolean
  error: string | null
  reload: () => void
  toggleBool: (id: string, fieldId: string) => void
  setVal: (id: string, fieldId: string, value: string) => void
  setAvaria: (id: string, v: 'sim' | 'nao') => void
  addObs: (id: string, aba: ProcessoStatus, text: string) => void
  addVencUpdate: (id: string, text: string) => void
  advance: (id: string) => void
  regress: (id: string) => void
  moveStatus: (id: string, to: ProcessoStatus) => void
  // Baixa de recebimento (parcelas do CRM + etapa do processo).
  darBaixa: (id: string, instId: string, data: string, valor: number) => void
  desfazerBaixa: (id: string, instId: string) => void
  marcarRecebido: (id: string, data: string, baixarParcelas: boolean) => void
}

export function useBoard(
  currentUserId: string | null,
  onToast: (msg: string) => void,
): UseBoard {
  const [items, setItems] = useState<BoardItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Espelho sempre atualizado dos itens, para computar o patch de forma
  // síncrona (fora do updater do setState) antes de persistir.
  const itemsRef = useRef<BoardItem[]>([])
  useEffect(() => {
    itemsRef.current = items
  }, [items])

  const reload = useCallback(() => {
    setLoading(true)
    loadBoard()
      .then((data) => {
        setItems(data)
        setError(null)
      })
      .catch((e) => setError(e.message ?? String(e)))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    reload()
  }, [reload])

  // Aplica uma mutação otimista na lista local e persiste no Supabase.
  // `mutate` recebe o processo atual e devolve o patch (campos/obs/log/status).
  const apply = useCallback(
    (
      id: string,
      mutate: (p: Processo) => Partial<Pick<Processo, 'campos' | 'obs' | 'log' | 'status'>>,
    ) => {
      if (!currentUserId) return
      const it = itemsRef.current.find((x) => x.processo.id === id)
      if (!it) return
      // Computa o patch a partir do estado atual (ref) — não dentro do updater.
      const patch = mutate(it.processo)
      setItems((prev) =>
        prev.map((x) =>
          x.processo.id === id ? { ...x, processo: { ...x.processo, ...patch } } : x,
        ),
      )
      saveProcesso(id, patch).catch((e) => {
        onToast('Erro ao salvar — recarregando.')
        console.error(e)
        reload()
      })
    },
    [currentUserId, onToast, reload],
  )

  const log = (p: Processo, txt: string): LogEntry[] => [
    { who: currentUserId!, txt, at: nowISO() },
    ...p.log,
  ]

  const toggleBool = useCallback(
    (id: string, fieldId: string) =>
      apply(id, (p) => {
        const def = ALL_FIELDS[fieldId]
        const campos = { ...p.campos }
        const was = !!campos[fieldId]?.by
        if (was) {
          delete campos[fieldId]
        } else {
          campos[fieldId] = { by: currentUserId!, at: nowISO() }
        }
        return {
          campos,
          log: log(p, `${was ? 'desmarcou' : 'marcou'} "${def?.label ?? fieldId}"`),
        }
      }),
    [apply, currentUserId],
  )

  const setVal = useCallback(
    (id: string, fieldId: string, value: string) =>
      apply(id, (p) => {
        const def = ALL_FIELDS[fieldId]
        const campos = { ...p.campos }
        const v = value.trim()
        if (v) {
          campos[fieldId] = { value: v, by: currentUserId!, at: nowISO() }
        } else {
          delete campos[fieldId]
        }
        return {
          campos,
          log: log(p, v ? `preencheu ${def?.label ?? fieldId}: ${v}` : `limpou ${def?.label ?? fieldId}`),
        }
      }),
    [apply, currentUserId],
  )

  const setAvaria = useCallback(
    (id: string, v: 'sim' | 'nao') =>
      apply(id, (p) => {
        const campos = { ...p.campos }
        campos['ac_avaria'] = { value: v, by: currentUserId!, at: nowISO() }
        if (v === 'nao') delete campos['ac_avaria_valor']
        return {
          campos,
          log: log(p, `marcou avaria: ${v === 'sim' ? 'Sim' : 'Não'}`),
        }
      }),
    [apply, currentUserId],
  )

  const addObs = useCallback(
    (id: string, aba: ProcessoStatus, text: string) => {
      const t = text.trim()
      if (!t) return
      apply(id, (p) => {
        const obs = { ...p.obs }
        const note: ObsNote = { by: currentUserId!, at: nowISO(), text: t }
        obs[aba] = [note, ...(obs[aba] ?? [])]
        return { obs, log: log(p, `observou em ${ABAS[aba].label}`) }
      })
    },
    [apply, currentUserId],
  )

  const addVencUpdate = useCallback(
    (id: string, text: string) => {
      const t = text.trim()
      if (!t) return
      apply(id, (p) => {
        const obs = { ...p.obs }
        const note: ObsNote = { by: currentUserId!, at: nowISO(), text: t }
        obs[VENC_THREAD_KEY] = [note, ...(obs[VENC_THREAD_KEY] ?? [])]
        return { obs, log: log(p, 'atualizou o aviso de vencimento') }
      })
    },
    [apply, currentUserId],
  )

  const advance = useCallback(
    (id: string) => {
      const item = items.find((it) => it.processo.id === id)
      if (!item) return
      if (missingRequired(item.processo).length) return
      const next = NEXT[item.processo.status]
      if (!next) return
      apply(id, (p) => {
        const from = ABAS[p.status].label
        return {
          status: next,
          log: log(p, `avançou de "${from}" para "${ABAS[next].label}"`),
        }
      })
      onToast(`Movido para ${ABAS[next].label}`)
    },
    [apply, items, onToast],
  )

  // Volta para a etapa anterior (correção de engano). Fica registrado no log.
  const regress = useCallback(
    (id: string) => {
      const item = items.find((it) => it.processo.id === id)
      if (!item) return
      const idx = COL_ORDER.indexOf(item.processo.status)
      const prev = idx > 0 ? COL_ORDER[idx - 1] : null
      if (!prev) return
      apply(id, (p) => {
        const from = ABAS[p.status].label
        return {
          status: prev,
          log: log(p, `voltou de "${from}" para "${ABAS[prev].label}" (correção)`),
        }
      })
      onToast(`Voltou para ${ABAS[prev].label}`)
    },
    [apply, items, onToast],
  )

  const moveStatus = useCallback(
    (id: string, to: ProcessoStatus) =>
      apply(id, (p) => {
        if (to === p.status) return {}
        const from = ABAS[p.status].label
        return {
          status: to,
          log: log(p, `moveu manualmente de "${from}" para "${ABAS[to].label}"`),
        }
      }),
    [apply],
  )

  // Atualiza a parcela na tela e no banco (tabela do CRM). Se falhar, recarrega.
  const gravarParcela = useCallback(
    (
      id: string,
      instId: string,
      patch: Pick<Installment, 'is_received' | 'received_date' | 'received_amount'>,
    ) => {
      setItems((prev) =>
        prev.map((x) =>
          x.processo.id === id
            ? { ...x, installments: x.installments.map((i) => (i.id === instId ? { ...i, ...patch } : i)) }
            : x,
        ),
      )
      saveInstallment(instId, patch).catch((e) => {
        onToast('Erro ao salvar a baixa — recarregando.')
        console.error(e)
        reload()
      })
    },
    [onToast, reload],
  )

  const darBaixa = useCallback(
    (id: string, instId: string, data: string, valor: number) => {
      if (!currentUserId) return
      const item = itemsRef.current.find((x) => x.processo.id === id)
      const inst = item?.installments.find((i) => i.id === instId)
      if (!item || !inst) return
      gravarParcela(id, instId, { is_received: true, received_date: data, received_amount: valor })
      apply(id, (p) => ({
        log: log(
          p,
          `deu baixa na parcela ${inst.installment_number}/${item.installments.length}: ${brl(valor)} recebidos em ${fmtDay(data)}`,
        ),
      }))
      onToast('Baixa registrada')
    },
    [apply, currentUserId, gravarParcela, onToast],
  )

  const desfazerBaixa = useCallback(
    (id: string, instId: string) => {
      if (!currentUserId) return
      const item = itemsRef.current.find((x) => x.processo.id === id)
      const inst = item?.installments.find((i) => i.id === instId)
      if (!item || !inst) return
      gravarParcela(id, instId, { is_received: false, received_date: null, received_amount: null })
      apply(id, (p) => ({
        log: log(p, `desfez a baixa da parcela ${inst.installment_number}/${item.installments.length}`),
      }))
      onToast('Baixa desfeita')
    },
    [apply, currentUserId, gravarParcela, onToast],
  )

  // Conclui o processo: baixa nas parcelas em aberto (opcional), marca "Recebimento
  // conferido" e move para "Recebido / Baixado".
  const marcarRecebido = useCallback(
    (id: string, data: string, baixarParcelas: boolean) => {
      if (!currentUserId) return
      const item = itemsRef.current.find((x) => x.processo.id === id)
      if (!item || item.processo.status === 'recebido') return
      const abertas = baixarParcelas ? item.installments.filter((i) => !i.is_received) : []
      for (const inst of abertas) {
        gravarParcela(id, inst.id, {
          is_received: true,
          received_date: data,
          received_amount: Number(inst.amount),
        })
      }
      apply(id, (p) => {
        const from = ABAS[p.status].label
        const campos = { ...p.campos }
        if (!campos['ac_receb']?.by) campos['ac_receb'] = { by: currentUserId, at: nowISO() }
        const extra = abertas.length
          ? ` — baixa em ${abertas.length} ${abertas.length === 1 ? 'parcela' : 'parcelas'} (${brl(abertas.reduce((s, i) => s + Number(i.amount), 0))})`
          : ''
        return {
          campos,
          status: 'recebido' as ProcessoStatus,
          log: log(p, `marcou como recebido em ${fmtDay(data)} e concluiu o processo (de "${from}")${extra}`),
        }
      })
      onToast('Processo marcado como recebido')
    },
    [apply, currentUserId, gravarParcela, onToast],
  )

  return useMemo(
    () => ({
      items,
      loading,
      error,
      reload,
      darBaixa,
      desfazerBaixa,
      marcarRecebido,
      toggleBool,
      setVal,
      setAvaria,
      addObs,
      addVencUpdate,
      advance,
      regress,
      moveStatus,
    }),
    [
      items,
      loading,
      error,
      reload,
      darBaixa,
      desfazerBaixa,
      marcarRecebido,
      toggleBool,
      setVal,
      setAvaria,
      addObs,
      addVencUpdate,
      advance,
      regress,
      moveStatus,
    ],
  )
}

// Reexport util pra componentes que só querem checar campos.
export { missingRequired }
export type { FieldEntry }
