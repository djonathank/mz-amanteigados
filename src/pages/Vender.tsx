import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useDb } from '../data/DbContext'
import { carregarBase, custoDaVariante, type Base } from '../data/calculos'
import { lerConfig, registrarVenda } from '../data/repos'
import { listarClientes, salvarEncomenda, type ClienteRow } from '../data/phase3'
import { formatBRL } from '../domain/money'
import { capitalizarNome } from '../domain/text'
import { Campo, FecharModal, Selecao, SeletorData } from './ui'

const FORMAS: [string, string][] = [
  ['pix', 'Pix'],
  ['dinheiro', 'Dinheiro'],
  ['cartao_debito', 'Cartão de débito'],
  ['cartao_credito', 'Cartão de crédito'],
]
const padraoData = () => {
  const hoje = new Date()
  return `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`
}
const proximoDia = (data: string) => {
  const proximo = new Date(`${data}T12:00:00`)
  proximo.setDate(proximo.getDate() + 1)
  return `${proximo.getFullYear()}-${String(proximo.getMonth() + 1).padStart(2, '0')}-${String(proximo.getDate()).padStart(2, '0')}`
}
const nomeProdutoVenda = (nome: string, limite: number) =>
  nome.length > limite ? `${nome.slice(0, limite)}...` : nome
const lerPercentual = (valor: string | undefined) => {
  const percentual = Number(String(valor ?? '0').trim().replace(',', '.'))
  return Number.isFinite(percentual) ? Math.max(0, percentual) : 0
}

export default function Vender() {
  const db = useDb()
  const nav = useNavigate()
  const [base, setBase] = useState<Base | null>(null)
  const [carrinho, setCarrinho] = useState<Record<string, number>>({})
  const [consumo, setConsumo] = useState<Record<string, Record<string, string>>>({})
  const [forma, setForma] = useState('')
  const [clienteId, setClienteId] = useState('')
  const [clientes, setClientes] = useState<ClienteRow[]>([])
  const [desconto, setDesconto] = useState('')
  const [modo, setModo] = useState<'agora' | 'agendada'>('agora')
  const [dataEntrega, setDataEntrega] = useState(padraoData())
  const [observacoes, setObservacoes] = useState('')
  const [motivoEstoquePendente, setMotivoEstoquePendente] = useState('')
  const [motivoEstoque, setMotivoEstoque] = useState('')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  useEffect(() => {
    let ativo = true
    void Promise.all([carregarBase(db), listarClientes(db)]).then(([dados, customers]) => {
      if (ativo) { setBase(dados); setClientes(customers) }
    })
      .catch((e) => { if (ativo) setErro(e instanceof Error ? e.message : String(e)) })
    return () => { ativo = false }
  }, [db])
  useEffect(() => {
    if (!forma) return
    let ativo = true
    void lerConfig(db).then((config) => {
      if (ativo) setBase((atual) => atual ? { ...atual, config } : atual)
    }).catch((e) => {
      if (ativo) setErro(e instanceof Error ? e.message : String(e))
    })
    return () => { ativo = false }
  }, [db, forma])
  if (!base) return erro
    ? <p className="notice error" role="alert">{erro}</p>
    : <p className="notice" role="status">Carregando produtos...</p>

  const itens = base.variantes.filter((v) => carrinho[v.id])
  const subtotal = itens.reduce((s, v) => s + carrinho[v.id] * v.preco_cents, 0)
  const descontoCents = Math.round(Number(desconto || 0) * 100)
  const totalBase = modo === 'agora' ? Math.max(0, subtotal - descontoCents) : subtotal
  const taxaPercentual = forma === 'cartao_credito' ? lerPercentual(base.config.taxa_cartao_credito)
    : forma === 'cartao_debito' ? lerPercentual(base.config.taxa_cartao_debito)
      : forma === 'pix' ? lerPercentual(base.config.taxa_pix) : 0
  const taxaCents = modo === 'agora' && forma ? Math.round(totalBase * taxaPercentual / 100) : 0
  const total = totalBase + taxaCents
  const hoje = padraoData()
  const dataMinimaEncomenda = proximoDia(hoje)
  const mudar = (id: string, d: number) => setCarrinho((atual) => ({ ...atual, [id]: Math.max(0, (atual[id] ?? 0) + d) }))
  const mudarConsumo = (varianteId: string, insumoId: string, quantidade: string) => setConsumo((atual) => ({
    ...atual, [varianteId]: { ...atual[varianteId], [insumoId]: quantidade },
  }))
  const estoqueAgendadoInsuficiente = modo === 'agendada' && itens.some((item) =>
    (item.estoque_atual ?? 0) <= 0 || carrinho[item.id] > (item.estoque_atual ?? 0))
  const finalizar = async (motivoEstoqueNegativo?: string) => {
    if (!itens.length || salvando || !clienteId || (modo === 'agora' && (!forma || descontoCents > subtotal))
      || (modo === 'agendada' && (!dataEntrega || dataEntrega < dataMinimaEncomenda))) return
    setSalvando(true)
    setErro('')
    try {
      if (modo === 'agendada') {
        if (estoqueAgendadoInsuficiente && !motivoEstoqueNegativo) {
          setMotivoEstoquePendente('O pedido possui produto com estoque zerado ou negativo. Informe o motivo para confirmar o agendamento.')
          return
        }
        const encomendaId = await salvarEncomenda(db, {
          clienteId: clienteId || undefined,
          dataEntrega,
          observacoes: [observacoes, motivoEstoqueNegativo ? `Motivo do estoque: ${motivoEstoqueNegativo}` : ''].filter(Boolean).join('\n'),
          itens: itens.map((v) => ({ varianteId: v.id, quantidade: carrinho[v.id], precoUnitCents: v.preco_cents })),
        })
        nav('/encomendas', { state: { pedidoAgendado: true, encomendaId } })
        return
      }
      const venda = (reason?: string) => registrarVenda(db, {
        forma,
        clienteId: clienteId || null,
        descontoCents,
        motivoEstoqueNegativo: reason,
        itens: itens.map((v) => {
          const componentes = (v.componentes ?? []).map((c) => ({ insumoId: c.insumo_id, quantidade: Number(consumo[v.id]?.[c.insumo_id] ?? c.quantidade) }))
          const custoEstimado = (v.componentes ?? []).reduce((sum, c) => sum + (base.insumos.find((material) => material.id === c.insumo_id)?.custo_medio ?? 0) * c.quantidade, 0)
          const custoReal = componentes.reduce((sum, c) => sum + (base.insumos.find((material) => material.id === c.insumoId)?.custo_medio ?? 0) * c.quantidade, 0)
          return { varianteId: v.id, quantidade: carrinho[v.id], precoCents: v.preco_cents,
            custoCents: Math.max(0, custoDaVariante(v, base) - custoEstimado + custoReal), componentes }
        }),
      })
      let id: string
      try {
        id = await venda(motivoEstoqueNegativo)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        if (motivoEstoqueNegativo || (!message.includes('estoque insuficiente') && !message.includes('saldo negativo'))) throw error
        setMotivoEstoquePendente(message)
        return
      }
      nav(`/venda/${id}`)
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e))
    } finally {
      setSalvando(false)
    }
  }

  return (
    <>
      <h1>Vendas</h1>
      <p className="sb">Venda agora ou agende uma venda para outra data.</p>
      <div className="sg" role="group" aria-label="Tipo de pedido">
        <button type="button" className={modo === 'agora' ? 'a' : ''} onClick={() => setModo('agora')}>Vender agora</button>
        <button type="button" className={modo === 'agendada' ? 'a' : ''} onClick={() => { setModo('agendada'); if (dataEntrega < dataMinimaEncomenda) setDataEntrega(dataMinimaEncomenda) }}>Venda agendada</button>
      </div>
      {erro && <p className="notice error" role="alert">{erro}</p>}
      {base.variantes.length === 0 && <p className="notice">Cadastre um produto em Mais, Produtos à venda.</p>}
      <section className="cd order-intro-card">
        <h2>Pedido</h2>
        <Selecao rotulo="Cliente obrigatório" placeholder="Selecionar cliente" id="venda.cliente" valor={clienteId}
          onChange={setClienteId} opcoes={clientes.map((customer) => [customer.id, capitalizarNome(customer.nome)])} />
        <div className="order-intro-summary"><span>Quantidade</span><b>{itens.reduce((sum, item) => sum + carrinho[item.id], 0) || 0} un</b></div>
      </section>
      {clienteId && <>
      <section className="sales-products">
        <div className="g product-grid">
        {base.variantes.map((v) => (
          <button className="tl" key={v.id} data-testid="venda.produto" onClick={() => mudar(v.id, 1)}>
            <span className="product-add" aria-hidden="true">+</span>
            <strong title={v.nome}>{nomeProdutoVenda(v.nome, 25)}</strong>{formatBRL(v.preco_cents)}
          </button>
        ))}
        </div>
      </section>
      {itens.length > 0 && <div className="cd cart-card">
          <h2>{modo === 'agendada' ? 'Venda agendada' : 'Sua venda'}</h2>
          <div className="cart-lines">
            {itens.map((item) => <div className="r cart-line" key={item.id}>
              <span title={item.nome}>{item.nome}<small>{formatBRL(item.preco_cents * carrinho[item.id])}</small></span>
              <div className="quantity-controls" aria-label={`Quantidade de ${item.produto_nome} ${item.nome}`}>
                <button className="lk" type="button" aria-label={`Remover uma unidade de ${item.nome}`} onClick={() => mudar(item.id, -1)}>−</button>
                <b>{carrinho[item.id]}</b>
                <button className="lk" type="button" aria-label={`Adicionar uma unidade de ${item.nome}`} onClick={() => mudar(item.id, 1)}>+</button>
              </div>
              {(item.componentes ?? []).map((componente) => {
                const insumo = base.insumos.find((material) => material.id === componente.insumo_id)
                if (!insumo) return null
                return <label className="fl" key={componente.insumo_id}><small>{insumo.tipo === 'rotulo' ? 'Rótulo' : 'Embalagem'}: {insumo.nome} (por unidade)</small>
                  <input type="number" min="0" step="0.01" value={consumo[item.id]?.[componente.insumo_id] ?? componente.quantidade}
                    onChange={(event) => mudarConsumo(item.id, componente.insumo_id, event.target.value)} />
                </label>
              })}
            </div>)}
          </div>
          {modo === 'agendada' ? <>
            <SeletorData rotulo="Data da entrega" id="encomenda.data" valor={dataEntrega}
              min={dataMinimaEncomenda} required onChange={setDataEntrega} />
            <Campo rotulo="Observações" id="encomenda.observacoes" valor={observacoes} onChange={setObservacoes} />
          </> : <>
            <SeletorData rotulo="Data da venda" id="venda.data" valor={hoje} disabled onChange={() => undefined} />
            <Campo rotulo="Desconto (R$)" id="venda.desconto" valor={desconto} onChange={setDesconto} mascara="dinheiro" />
          </>}
          {descontoCents > subtotal && <p className="notice error" role="alert">O desconto não pode ser maior que o subtotal.</p>}
         </div>}
      {modo === 'agora' && itens.length > 0 && <div className="sg approved-payment" role="group" aria-label="Forma de pagamento">
        {FORMAS.map(([value, label]) => <button key={value} type="button" className={forma === value ? 'a' : ''} onClick={() => setForma(value)}>{label}</button>)}
      </div>}
      {itens.length > 0 && (
        <div className="sales-summary" role="region" aria-label="Resumo do carrinho">
          <div className="sales-summary-details">
            <div className="sales-summary-row"><span>Quantidade de itens</span><b>{itens.reduce((sum, item) => sum + carrinho[item.id], 0)} un</b></div>
            <div className="sales-summary-row"><span>Valor total dos itens</span><b>{formatBRL(subtotal)}</b></div>
            <div className="sales-summary-row"><span>Valor total de desconto</span><b>{formatBRL(modo === 'agora' ? descontoCents : 0)}</b></div>
            <div className="sales-summary-row"><span>Valor total das taxas</span><b>{formatBRL(taxaCents)}</b></div>
            <div className="sales-summary-row sales-summary-grand-total"><span>Valor total da compra</span><b>{formatBRL(total)}</b></div>
          </div>
          <button className="bt" data-testid="venda.finalizar"
            disabled={salvando || !clienteId || (modo === 'agora' && (!forma || descontoCents > subtotal))
              || (modo === 'agendada' && (!dataEntrega || dataEntrega < dataMinimaEncomenda))}
            onClick={() => void finalizar()}>
            {salvando ? 'Salvando...' : modo === 'agora' ? 'Finalizar venda' : 'Agendar venda'}
          </button>
        </div>
      )}
      </>}
      {motivoEstoquePendente && <div className="alert-overlay">
        <section className="cd stock-modal" role="alertdialog" aria-modal="true" aria-labelledby="motivo-estoque-titulo">
          <FecharModal onClick={() => { setMotivoEstoquePendente(''); setMotivoEstoque('') }} />
          <h2 id="motivo-estoque-titulo">{modo === 'agendada' ? 'Confirmar pedido com estoque zerado ou negativo' : 'Confirmar venda com estoque zerado ou negativo'}</h2>
          <p className="notice error">{motivoEstoquePendente}</p>
          <Campo rotulo="Motivo" id="venda.motivo-estoque" valor={motivoEstoque} onChange={setMotivoEstoque} />
          <div className="alert-actions">
            <button className="bt o" type="button" onClick={() => { setMotivoEstoquePendente(''); setMotivoEstoque('') }}>Cancelar</button>
            <button className="bt" type="button" disabled={!motivoEstoque.trim() || salvando} onClick={() => { setMotivoEstoquePendente(''); void finalizar(motivoEstoque.trim()) }}>{modo === 'agendada' ? 'Agendar pedido' : 'Confirmar venda'}</button>
          </div>
        </section>
      </div>}
    </>
  )
}
