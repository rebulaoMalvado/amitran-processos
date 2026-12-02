import { useState } from 'react'
import type { useBoard } from '../hooks/useBoard'
import { brl, fmtDay, parseBRL } from '../lib/format'
import { toYMD } from '../lib/prazos'
import type { BoardItem } from '../lib/types'
import { Icon } from './Icon'
import { isLate } from './Stats'

type BoardApi = ReturnType<typeof useBoard>

const inputCls =
  'w-full rounded-[9px] border border-border-2 bg-card px-2.5 py-1.5 text-[13px] outline-none focus:border-primary focus:ring-2 focus:ring-primary-weak'

// Número -> texto de campo ("8000.5" -> "8000,5").
const paraCampo = (n: number) => String(n).replace('.', ',')

// Recebimento do processo: baixa por parcela (data + valor) e botão para marcar o
// processo inteiro como recebido (dá baixa nas parcelas em aberto e conclui).
export function RecebimentoCard({ item, board }: { item: BoardItem; board: BoardApi }) {
  const { processo, installments } = item
  const id = processo.id
  const total = installments.length
  const concluido = processo.status === 'recebido'
  const abertas = installments.filter((i) => !i.is_received)
  const somaAbertas = abertas.reduce((s, i) => s + Number(i.amount), 0)
  const somaRecebida = installments
    .filter((i) => i.is_received)
    .reduce((s, i) => s + Number(i.received_amount ?? i.amount), 0)

  const [abertaId, setAbertaId] = useState<string | null>(null) // parcela com o formulário aberto
  const [data, setData] = useState(toYMD(new Date()))
  const [valor, setValor] = useState('')
  const [erro, setErro] = useState<string | null>(null)

  const [concluindo, setConcluindo] = useState(false)
  const [dataConc, setDataConc] = useState(toYMD(new Date()))
  const [baixarTodas, setBaixarTodas] = useState(true)

  function abrirBaixa(instId: string, amount: number) {
    setAbertaId(instId)
    setData(toYMD(new Date()))
    setValor(paraCampo(amount))
    setErro(null)
  }

  function confirmarBaixa(instId: string) {
    const v = parseBRL(valor)
    if (!data) return setErro('Informe a data do recebimento.')
    if (isNaN(v) || v <= 0) return setErro('Informe um valor válido.')
    board.darBaixa(id, instId, data, v)
    setAbertaId(null)
  }

  function confirmarConclusao() {
    if (!dataConc) return
    board.marcarRecebido(id, dataConc, baixarTodas && abertas.length > 0)
    setConcluindo(false)
  }

  return (
    <div className="mb-5 rounded-xl border border-border bg-[#F7F8FA] p-3.5">
      <div className="mb-2.5 flex items-center gap-2">
        <Icon name="wallet" className="h-4 w-4 text-muted-2" />
        <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-2">Recebimento</span>
        {total > 0 && (
          <span className="ml-auto text-[11.5px] text-muted">
            {total - abertas.length}/{total} parcelas · {brl(somaRecebida)} recebidos
          </span>
        )}
      </div>

      {total === 0 ? (
        <div className="text-[12px] text-muted-2">
          Este processo não tem parcelas cadastradas no CRM. Quando o pagamento cair, use o botão abaixo.
        </div>
      ) : (
        <div className="flex flex-col gap-1.5">
          {installments.map((i) => {
            const late = isLate(i)
            const aberta = abertaId === i.id
            const diferente = i.is_received && i.received_amount != null && Number(i.received_amount) !== Number(i.amount)
            return (
              <div key={i.id} className="rounded-[9px] border border-border bg-card px-2.5 py-2">
                <div className="flex items-center gap-2 text-[12px]">
                  <span className="font-semibold text-text">
                    {i.installment_number}/{total}
                  </span>
                  <span className="text-muted">{brl(Number(i.amount))}</span>
                  <span className="text-muted-2">vence {fmtDay(i.due_date)}</span>
                  {i.is_received ? (
                    <>
                      <span className="ml-auto rounded-md bg-[#EAF6EC] px-1.5 py-0.5 text-[10px] font-semibold text-[#15803d]">
                        recebida {i.received_date ? fmtDay(i.received_date) : ''}
                        {diferente ? ` · ${brl(Number(i.received_amount))}` : ''}
                      </span>
                      <button
                        onClick={() => {
                          if (confirm(`Desfazer a baixa da parcela ${i.installment_number}/${total}?`))
                            board.desfazerBaixa(id, i.id)
                        }}
                        className="text-[11px] font-medium text-muted-2 underline hover:text-[#b91c1c]"
                      >
                        desfazer
                      </button>
                    </>
                  ) : (
                    <>
                      <span
                        className={
                          'ml-auto rounded-md px-1.5 py-0.5 text-[10px] font-semibold ' +
                          (late ? 'bg-[#FCEBEA] text-[#b91c1c]' : 'bg-[#F1F3F6] text-muted')
                        }
                      >
                        {late ? 'em atraso' : 'em aberto'}
                      </span>
                      {!aberta && (
                        <button
                          onClick={() => abrirBaixa(i.id, Number(i.amount))}
                          className="rounded-md border border-primary bg-card px-2 py-0.5 text-[11px] font-semibold text-primary hover:bg-primary-weak"
                        >
                          Dar baixa
                        </button>
                      )}
                    </>
                  )}
                </div>

                {aberta && (
                  <div className="mt-2 rounded-lg border border-border bg-[#F7F8FA] p-2.5">
                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="block">
                        <span className="mb-1 block text-[11px] font-semibold text-muted">Recebido em</span>
                        <input type="date" className={inputCls} value={data} onChange={(e) => setData(e.target.value)} />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-[11px] font-semibold text-muted">Valor recebido (R$)</span>
                        <input
                          className={inputCls}
                          value={valor}
                          inputMode="decimal"
                          onChange={(e) => setValor(e.target.value)}
                        />
                      </label>
                    </div>
                    {erro && <div className="mt-2 text-[11.5px] font-medium text-[#b91c1c]">{erro}</div>}
                    <div className="mt-2.5 flex gap-2">
                      <button
                        onClick={() => setAbertaId(null)}
                        className="flex-1 rounded-[9px] border border-border-2 bg-card py-1.5 text-[12.5px] font-semibold text-muted hover:bg-[#F3F5F8]"
                      >
                        Cancelar
                      </button>
                      <button
                        onClick={() => confirmarBaixa(i.id)}
                        className="flex-1 rounded-[9px] bg-primary py-1.5 text-[12.5px] font-semibold text-white hover:bg-primary-hover"
                      >
                        Confirmar baixa
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {concluido ? (
        <div className="mt-3 flex items-center gap-2 text-[12.5px] font-medium text-st-recebido">
          <Icon name="check" className="h-4 w-4" />
          Processo recebido e baixado
        </div>
      ) : !concluindo ? (
        <button
          onClick={() => {
            setConcluindo(true)
            setDataConc(toYMD(new Date()))
            setBaixarTodas(true)
          }}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-[9px] border border-[#16A34A] bg-card py-2 text-[13px] font-semibold text-[#15803d] hover:bg-[#EAF6EC]"
        >
          <Icon name="check" className="h-4 w-4 [stroke-width:2.6]" />
          Marcar como recebido
        </button>
      ) : (
        <div className="mt-3 rounded-lg border border-[#BFE3C6] bg-[#F3FBF5] p-3">
          <label className="block">
            <span className="mb-1 block text-[11px] font-semibold text-muted">Data do recebimento</span>
            <input type="date" className={inputCls} value={dataConc} onChange={(e) => setDataConc(e.target.value)} />
          </label>
          {abertas.length > 0 && (
            <label className="mt-2.5 flex cursor-pointer items-start gap-2 text-[12px] text-muted">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={baixarTodas}
                onChange={(e) => setBaixarTodas(e.target.checked)}
              />
              <span>
                Dar baixa também {abertas.length === 1 ? 'na parcela em aberto' : `nas ${abertas.length} parcelas em aberto`}{' '}
                (<b className="font-semibold text-text">{brl(somaAbertas)}</b>)
              </span>
            </label>
          )}
          <div className="mt-2.5 text-[11.5px] text-muted-2">
            O processo vai para <b className="font-semibold">Recebido / Baixado</b> e fica registrado no histórico.
          </div>
          <div className="mt-2.5 flex gap-2">
            <button
              onClick={() => setConcluindo(false)}
              className="flex-1 rounded-[9px] border border-border-2 bg-card py-1.5 text-[12.5px] font-semibold text-muted hover:bg-[#F3F5F8]"
            >
              Cancelar
            </button>
            <button
              onClick={confirmarConclusao}
              className="flex-1 rounded-[9px] bg-[#16A34A] py-1.5 text-[12.5px] font-semibold text-white hover:brightness-95"
            >
              Confirmar recebimento
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
