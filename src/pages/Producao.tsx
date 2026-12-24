import { useCallback, useEffect, useState } from 'react'
import { useDb } from '../data/DbContext'
import { carregarBase, type Base } from '../data/calculos'
import { ajustarEstoque, listarMovimentos } from '../data/phase2'
import { filtrarNumeroSemMascara } from '../domain/inputMask'
import { formatBRDateTime } from '../domain/date'
import { AppBar } from './BrandArt'
import { AlertaConclusao, BarraBusca, ContadorResultados, EstadoVazio, FecharModal, Icon, Selecao, useModalAcessivel } from './ui'

type Modo = 'producao' | 'perda'

interface MovimentoProducao {
  id: string
  item_nome: string
  variante_nome: string | null
  quantidade: number
  tipo: string
  data: string
  motivo: string | null
}

const nomePeriodo = (data: string) => {
  const hoje = new Date()
  const inicioHoje = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())
  const valor = new Date(data)
  if (valor >= inicioHoje) return 'Hoje'
  const inicioOntem = new Date(inicioHoje)
  inicioOntem.setDate(inicioOntem.getDate() - 1)
  if (valor >= inicioOntem) return 'Ontem'
  const inicioSemana = new Date(inicioHoje)
  inicioSemana.setDate(inicioSemana.getDate() - 6)
  if (valor >= inicioSemana) return 'Esta semana'
  const inicioMes = new Date(hoje.getFullYear(), hoje.getMonth(), 1)
  if (valor >= inicioMes) return 'Este mês'
  return valor.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
}

export default function Producao() {
  const db = useDb()
  const [base, setBase] = useState<Base | null>(null)
  const [varianteId, setVarianteId] = useState('')
  const [quantidade, setQuantidade] = useState('')
  const [motivo, setMotivo] = useState('')
  const [modo, setModo] = useState<Modo>('producao')
  const [historico, setHistorico] = useState<MovimentoProducao[]>([])
  const [erro, setErro] = useState('')
  const [confirmacao, setConfirmacao] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [formAberto, setFormAberto] = useState(false)
  const [busca, setBusca] = useState('')
  const [periodo, setPeriodo] = useState<'hoje' | 'semana' | 'mes'>('hoje')
  const [resumoPeriodo, setResumoPeriodo] = useState({ produzido: 0, perdas: 0 })

  const carregarResumo = useCallback(async (sel: 'hoje' | 'semana' | 'mes') => {
    const agora = new Date()
    const inicioHoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate())
    const inicioSemana = new Date(inicioHoje)
    inicioSemana.setDate(inicioSemana.getDate() - 6)
    const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1)
    const inicioIso = (sel === 'hoje' ? inicioHoje : sel === 'semana' ? inicioSemana : inicioMes).toISOString()
    const rows = await db.query<{ tipo: string; total: number }>(
      `SELECT tipo, COALESCE(SUM(ABS(quantidade)), 0) AS total
       FROM movimento_estoque
       WHERE deleted_at IS NULL AND item_tipo = 'variante' AND tipo IN ('producao', 'perda') AND data >= ?
       GROUP BY tipo`,
      [inicioIso],
    )
    const produzido = Number(rows.find((r) => r.tipo === 'producao')?.total ?? 0)
    const perdas = Number(rows.find((r) => r.tipo === 'perda')?.total ?? 0)
    setResumoPeriodo({ produzido, perdas })
  }, [db])

  const carregar = useCallback(async () => {
    const [dados, producoes, perdas] = await Promise.all([
      carregarBase(db),
      listarMovimentos(db, 'variante', undefined, undefined, undefined, undefined, 'producao'),
      listarMovimentos(db, 'variante', undefined, undefined, undefined, undefined, 'perda'),
    ])
    setBase(dados)
    setHistorico([
      ...producoes.items.map((item) => ({ ...item, tipo: 'producao' })),
      ...perdas.items.map((item) => ({ ...item, tipo: 'perda' })),
    ].sort((a, b) => b.data.localeCompare(a.data)).slice(0, 20) as MovimentoProducao[])
  }, [db])

  useEffect(() => {
    void carregar().catch((error) => setErro(error instanceof Error ? error.message : String(error)))
  }, [carregar])

  useEffect(() => {
    void carregarResumo(periodo).catch(() => undefined)
  }, [carregarResumo, periodo, historico])

  useModalAcessivel(formAberto, () => setFormAberto(false), '#producao-form')

  if (!base) return erro
    ? <p className="notice error" role="alert">{erro}</p>
    : <p className="notice" role="status">Carregando produção...</p>

  const variante = base.variantes.find((item) => item.id === varianteId)
  const quantidadeNumero = Number(quantidade)
  const quantidadeValida = quantidade.trim() !== ''
    && Number.isInteger(quantidadeNumero)
    && quantidadeNumero > 0
    && quantidadeNumero <= 999999
  const saldoAtual = Number(variante?.estoque_atual ?? 0)
  const perdaValida = modo !== 'perda' || quantidadeNumero <= saldoAtual
  const podeSalvar = Boolean(variante)
    && quantidadeValida
    && perdaValida
    && (modo === 'producao' || Boolean(motivo.trim()))
    && !salvando

  const registrar = async () => {
    if (!variante || !podeSalvar) return
    setSalvando(true)
    setErro('')
    try {
      await ajustarEstoque(db, {
        tipo: 'variante',
        id: variante.id,
        quantidade: modo === 'perda' ? -quantidadeNumero : quantidadeNumero,
        motivo: modo === 'perda' ? motivo.trim() : 'Produção registrada',
        operacao: modo,
      })
      setConfirmacao(modo === 'perda' ? 'Perda registrada.' : 'Produção registrada.')
      setQuantidade('')
      setMotivo('')
      setFormAberto(false)
      await carregar()
    } catch (error) {
      setErro(error instanceof Error ? error.message : String(error))
    } finally {
      setSalvando(false)
    }
  }

  const abrir = (tipo: Modo) => {
    setModo(tipo)
    setQuantidade('')
    setMotivo('')
    setErro('')
    setFormAberto(true)
  }

  const termoHistorico = busca.trim().toLocaleLowerCase('pt-BR')
  const historicoFiltrado = termoHistorico
    ? historico.filter((item) =>
      `${item.item_nome} ${item.variante_nome ?? ''} ${item.motivo ?? ''}`
        .toLocaleLowerCase('pt-BR')
        .includes(termoHistorico)
    )
    : historico

  const totalProduzido = resumoPeriodo.produzido
  const totalPerdas = resumoPeriodo.perdas
  const totalMov = totalProduzido + totalPerdas
  const taxaRendimento = totalMov > 0 ? Math.round((totalProduzido / totalMov) * 100) : 100
  const labelPeriodo = periodo === 'hoje' ? 'de Hoje' : periodo === 'semana' ? 'da Semana' : 'do Mês'
  const percentualPerda = totalMov > 0 ? Math.round((totalPerdas / totalMov) * 100) : 0

  return (
    <div className="mz-page">
      <AppBar title="Produção" backTo="/mais" />
      <div className="mz-content">
      <p className="sb">Selecione o produto, informe a quantidade e registre a movimentação.</p>

      {erro && <p className="notice error" role="alert">{erro}</p>}

      <div className="sg" role="tablist" aria-label="Período da produção">
        {([['hoje', 'Hoje'], ['semana', 'Semana'], ['mes', 'Mês']] as const).map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={periodo === key} className={periodo === key ? 'a' : ''} onClick={() => setPeriodo(key)}>
            {label}
          </button>
        ))}
      </div>

      <section className="cd mz-production-ring-card" aria-label="Resumo de rendimento">
        <div
          className="mz-ring"
          style={{ background: `conic-gradient(var(--mz-success) ${taxaRendimento * 3.6}deg, var(--ln) 0deg)` }}
          aria-label={`Rendimento de ${taxaRendimento}%`}
        >
          <span>{taxaRendimento}%</span>
        </div>
        <div>
          <small>Produção {labelPeriodo}</small>
          <b>{totalMov} unidade(s)</b>
          <span className="mz-kpi-meta positive">{totalProduzido} produzida(s)</span>
        </div>
      </section>

      <div className="g mz-production-stats">
        <div className="cd mz-stat-box">
          <small>Rendimento</small>
          <b className="signed-positive">{totalProduzido} un</b>
        </div>
        <div className="cd mz-stat-box">
          <small>Perdas</small>
          <b className="signed-negative">{totalPerdas} un ({percentualPerda}%)</b>
        </div>
      </div>

      <section className="production-actions">
        <button type="button" className="production-action-primary" onClick={() => abrir('producao')}>
          <span><Icon name="add" /></span>
          <div><small>Entrada no estoque</small><b>Registrar produção</b></div>
          <Icon name="arrow" size={18} />
        </button>
        <button type="button" className="production-action-loss" onClick={() => abrir('perda')}>
          <span><Icon name="trash" /></span>
          <div><small>Saída do estoque</small><b>Registrar perda</b></div>
          <Icon name="arrow" size={18} />
        </button>
      </section>

      <section className="cd production-history">
        <div className="section-heading">
          <h2>Movimentações recentes</h2>
          <ContadorResultados quantidade={historicoFiltrado.length} entidade="movimentação" />
        </div>
        <BarraBusca value={busca} onChange={setBusca} placeholder="Buscar movimentação..." label="Buscar movimentação" />
        {historicoFiltrado.length === 0
          ? <EstadoVazio
            titulo={busca.trim() ? 'Nenhuma movimentação encontrada' : 'Nenhuma movimentação'}
            descricao={busca.trim() ? 'Tente buscar por outro produto ou motivo.' : 'Produções e perdas aparecerão aqui.'}
            icon="stock"
          />
          : historicoFiltrado.map((item, index) => (
            <div key={item.id}>
              {(index === 0 || nomePeriodo(historicoFiltrado[index - 1].data) !== nomePeriodo(item.data)) && (
                <div className="list-period-heading">{nomePeriodo(item.data)}</div>
              )}
            <div className="production-history-row">
              <span className={`production-history-icon ${item.tipo}`}>
                <Icon name={item.tipo === 'perda' ? 'trash' : 'stock'} size={18} />
              </span>
              <div>
                <b>{item.variante_nome || item.item_nome}</b>
                <small>{item.motivo || (item.tipo === 'perda' ? 'Perda registrada' : 'Produção registrada')} · {formatBRDateTime(item.data)}</small>
              </div>
              <strong className={item.tipo === 'perda' ? 'signed-negative' : 'signed-positive'}>
                {item.quantidade > 0 ? '+' : ''}{item.quantidade} un
              </strong>
            </div>
            </div>
          ))}
      </section>

      {formAberto && (
        <div className="alert-overlay" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setFormAberto(false)
        }}>
          <section id="producao-form" className="alert-dialog stock-modal" role="dialog" aria-modal="true" aria-labelledby="producao-form-title" tabIndex={-1}>
            <FecharModal onClick={() => setFormAberto(false)} />
            <span className="alert-icon"><Icon name={modo === 'perda' ? 'trash' : 'stock'} size={26} /></span>
            <h2 id="producao-form-title">{modo === 'perda' ? 'Registrar perda' : 'Registrar produção'}</h2>
            <Selecao
              rotulo="Variante"
              id="producao.variante"
              valor={varianteId}
              onChange={(value) => {
                setVarianteId(value)
                setErro('')
              }}
              placeholder="Selecione o produto"
              opcoes={base.variantes.map((item) => [
                item.id,
                item.nome,
              ])}
              required
            />
            {variante && <p><b>{variante.nome}</b><br />Saldo atual: {saldoAtual} un</p>}
            <label className="stock-modal-field">
              <span>Quantidade</span>
              <input
                autoFocus
                type="text"
                inputMode="numeric"
                value={quantidade}
                maxLength={6}
                onChange={(event) => {
                  setQuantidade(filtrarNumeroSemMascara(event.target.value, false, 6))
                  setErro('')
                }}
              />
            </label>
            <label className="stock-modal-field">
              <span>Motivo {modo === 'perda' ? '(obrigatório)' : '(opcional)'}</span>
              <input
                type="text"
                value={motivo}
                maxLength={100}
                onChange={(event) => setMotivo(event.target.value)}
                placeholder={modo === 'perda' ? 'Ex.: produto vencido' : 'Ex.: produção do dia'}
              />
            </label>
            {variante && (
              <p id="producao-saldo-previsto" className={`stock-balance-preview${perdaValida ? '' : ' error'}`}>
                Saldo atual: <b>{saldoAtual}</b>{quantidadeValida ? <>
                  {' '}{modo === 'perda' ? '-' : '+'}{' '}<b>{quantidadeNumero}</b>{' = '}<b>{modo === 'perda' ? saldoAtual - quantidadeNumero : saldoAtual + quantidadeNumero}</b> un
                </> : ' un'}
              </p>
            )}
            {variante && saldoAtual < 0 && <p className="notice error" role="alert">O saldo atual deve ser ajustado para zero antes de registrar movimentações.</p>}
            {modo === 'perda' && quantidadeValida && !perdaValida && (
              <p className="notice error" role="alert">A perda não pode deixar o saldo menor que zero.</p>
            )}
            {erro && <p className="notice error" role="alert">{erro}</p>}
            <div className="alert-actions">
              <button className="bt o" type="button" disabled={salvando} onClick={() => setFormAberto(false)}>Cancelar</button>
              <button className="bt" type="button" disabled={!podeSalvar} onClick={() => void registrar()}>
                {salvando ? 'Salvando...' : modo === 'perda' ? 'Registrar perda' : 'Registrar produção'}
              </button>
            </div>
          </section>
        </div>
      )}

      <AlertaConclusao mensagem={confirmacao} onConcluir={() => setConfirmacao('')} />
      </div>
    </div>
  )
}
