import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useDb } from '../data/DbContext'
import { carregarBase, custoDaVariante, type Base } from '../data/calculos'
import { kitSacolaInsumoIds, lerConfig, registrarVenda, salvarConfig } from '../data/repos'
import { listarClientes, listarEncomendas, listarItensEncomenda, salvarEncomenda, type ClienteRow } from '../data/phase3'
import { formatBRL } from '../domain/money'
import { capitalizarNome } from '../domain/text'
import { AppBar, CookieIcon } from './BrandArt'
import { BarraBusca, Campo, FecharModal, Icon, Selecao, SeletorData } from './ui'

const FORMAS: [string, string][] = [
  ['pix', 'Pix'],
  ['dinheiro', 'Dinheiro'],
  ['cartao_debito', 'Débito'],
  ['cartao_credito', 'Crédito'],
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
  const [searchParams] = useSearchParams()
  const editandoEncomendaId = searchParams.get('encomendaId') ?? ''
  const [base, setBase] = useState<Base | null>(null)
  const [carrinho, setCarrinho] = useState<Record<string, number>>({})
  const [busca, setBusca] = useState('')
  const [kitSacolaQtd, setKitSacolaQtd] = useState(0)
  const [kitModalAberto, setKitModalAberto] = useState(false)
  const [kitSacolaId, setKitSacolaId] = useState('')
  const [kitAdesivo1Id, setKitAdesivo1Id] = useState('')
  const [kitAdesivo2Id, setKitAdesivo2Id] = useState('')
  const [salvandoKit, setSalvandoKit] = useState(false)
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
    void Promise.all([
      carregarBase(db),
      listarClientes(db),
      editandoEncomendaId ? listarEncomendas(db) : Promise.resolve([]),
      editandoEncomendaId ? listarItensEncomenda(db, editandoEncomendaId) : Promise.resolve([]),
    ]).then(([dados, customers, orders, orderItems]) => {
      if (!ativo) return
      setBase(dados)
      setClientes(customers)
      setKitSacolaId(dados.config.kit_sacola_sacola_id ?? '')
      setKitAdesivo1Id(dados.config.kit_sacola_adesivo1_id ?? '')
      setKitAdesivo2Id(dados.config.kit_sacola_adesivo2_id ?? '')
      if (editandoEncomendaId) {
        const order = orders.find((row) => row.id === editandoEncomendaId && row.origem === 'agendada' && row.status === 'agendado')
        if (order) {
          setModo('agendada')
          setClienteId(order.cliente_id ?? '')
          setDataEntrega(order.data_entrega.slice(0, 10))
          setObservacoes(order.observacoes ?? '')
          setKitSacolaQtd(Math.max(1, Number(order.kit_sacola_qtd ?? 0)))
          setCarrinho(Object.fromEntries(orderItems.map((item) => [item.variante_id, item.quantidade])))
        }
      }
    })
      .catch((e) => { if (ativo) setErro(e instanceof Error ? e.message : String(e)) })
    return () => { ativo = false }
  }, [db, editandoEncomendaId])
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

  const qtdTotal = Object.values(carrinho).reduce((s, n) => s + n, 0)

  if (!base) {
    return (
      <div className="mz-page">
        <AppBar title="Nova Venda" backTo="/" />
        <div className="mz-content">
          {erro
            ? <p className="notice error" role="alert">{erro}</p>
            : <p className="notice" role="status">Carregando produtos...</p>}
        </div>
      </div>
    )
  }

  const termo = busca.trim().toLocaleLowerCase('pt-BR')
  const variantesVisiveis = base.variantes.filter((v) =>
    !termo || `${v.nome} ${v.produto_nome}`.toLocaleLowerCase('pt-BR').includes(termo),
  )
  const itens = base.variantes.filter((v) => carrinho[v.id])
  const kitInsumoIds = kitSacolaInsumoIds(base.config)
  const kitConfigurado = kitInsumoIds.length > 0
  const kitNomes = kitInsumoIds
    .map((id) => base.insumos.find((insumo) => insumo.id === id)?.nome)
    .filter((nome): nome is string => Boolean(nome))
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
  const mudar = (id: string, d: number) => setCarrinho((atual) => {
    const tinhaItens = Object.values(atual).some((q) => q > 0)
    const proximo = { ...atual, [id]: Math.max(0, (atual[id] ?? 0) + d) }
    const temItens = Object.values(proximo).some((q) => q > 0)
    if (!tinhaItens && temItens && kitConfigurado && !editandoEncomendaId) setKitSacolaQtd(1)
    if (temItens && kitConfigurado) setKitSacolaQtd((q) => Math.max(1, q))
    if (!temItens) setKitSacolaQtd(0)
    return proximo
  })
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
          id: editandoEncomendaId || undefined,
          clienteId: clienteId || undefined,
          dataEntrega,
          kitSacolaQtd: kitConfigurado ? kitSacolaQtd : 0,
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
        kitSacolaQtd: kitConfigurado ? kitSacolaQtd : 0,
        motivoEstoqueNegativo: reason,
        itens: itens.map((v) => ({ varianteId: v.id, quantidade: carrinho[v.id], precoCents: v.preco_cents, custoCents: custoDaVariante(v, base) })),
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
    <div className="mz-page">
      <AppBar
        title="Nova Venda"
        backTo="/"
        right={(
          <span className="mz-cart-badge" aria-label={`${qtdTotal} item(ns) no carrinho`}>
            <Icon name="cart" size={16} />
            <b>{qtdTotal}</b>
          </span>
        )}
      />

      <div className="mz-content">
        <div className="sg" role="group" aria-label="Tipo de pedido">
          <button type="button" className={modo === 'agora' ? 'a' : ''} onClick={() => setModo('agora')}>Vender agora</button>
          <button type="button" className={modo === 'agendada' ? 'a' : ''} onClick={() => { setModo('agendada'); if (dataEntrega < dataMinimaEncomenda) setDataEntrega(dataMinimaEncomenda) }}>Venda agendada</button>
        </div>

        {erro && <p className="notice error" role="alert">{erro}</p>}
        {base.variantes.length === 0 && <p className="notice">Cadastre um produto em Mais → Produtos à venda.</p>}

        <section className="cd mz-sale-client">
          <Selecao
            rotulo="Cliente"
            placeholder="Selecionar cliente"
            id="venda.cliente"
            valor={clienteId}
            onChange={setClienteId}
            opcoes={clientes.map((customer) => [customer.id, capitalizarNome(customer.nome)])}
            required
          />
          {!clientes.length && (
            <button type="button" className="lk" onClick={() => nav('/clientes#clientes-form')}>
              + Cadastrar primeiro cliente
            </button>
          )}
        </section>

        {clienteId && (
          <>
            <section className="sales-products">
              <div className="section-heading">
                <h2>Produtos</h2>
                <span className="list-result-count">{qtdTotal} un</span>
              </div>
              <BarraBusca value={busca} onChange={setBusca} placeholder="Buscar produto..." label="Buscar produto" />
              <div className="g product-grid">
                {variantesVisiveis.map((v) => {
                  const qty = carrinho[v.id] ?? 0
                  return (
                    <button
                      type="button"
                      className={`mz-product-card${qty > 0 ? ' selected' : ''}`}
                      key={v.id}
                      data-testid="venda.produto"
                      onClick={() => mudar(v.id, 1)}
                    >
                      <CookieIcon size={40} />
                      <div className="mz-product-card-info">
                        <strong title={v.nome}>{nomeProdutoVenda(v.nome, 28)}</strong>
                        <small>{v.peso_g ? `${v.peso_g} g` : v.volume_ml ? `${v.volume_ml} ml` : `Saldo: ${v.estoque_atual ?? 0}`}</small>
                        <b className="mz-price">{formatBRL(v.preco_cents)}</b>
                      </div>
                      {qty > 0 && <span className="mz-product-qty">{qty}</span>}
                    </button>
                  )
                })}
              </div>
            </section>

            {itens.length > 0 && (
              <div className="cd cart-card">
                <h2>{modo === 'agendada' ? 'Itens do agendamento' : 'Carrinho'}</h2>
                <div className="cart-lines">
                  {itens.map((item) => (
                    <div className="mz-cart-item" key={item.id}>
                      <CookieIcon size={36} />
                      <div className="mz-cart-item-info">
                        <b title={item.nome}>{item.nome}</b>
                        <small>{formatBRL(item.preco_cents)} un · Subtotal {formatBRL(item.preco_cents * carrinho[item.id])}</small>
                      </div>
                      <div className="mz-stepper" aria-label={`Quantidade de ${item.produto_nome} ${item.nome}`}>
                        <button type="button" aria-label={`Remover uma unidade de ${item.nome}`} onClick={() => mudar(item.id, -1)}>−</button>
                        <span>{carrinho[item.id]}</span>
                        <button type="button" aria-label={`Adicionar uma unidade de ${item.nome}`} onClick={() => mudar(item.id, 1)}>+</button>
                      </div>
                    </div>
                  ))}
                  <div className="mz-cart-item" data-testid="venda.kit-sacola">
                    <button
                      type="button"
                      onClick={() => setKitModalAberto(true)}
                      style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0, background: 'none', border: 0, padding: 0, textAlign: 'left', color: 'inherit', cursor: 'pointer' }}
                    >
                      <span style={{ width: 36, height: 36, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }} aria-hidden="true">
                        <Icon name="gift" size={24} />
                      </span>
                      <div className="mz-cart-item-info">
                        <b title={kitNomes.join(' + ')}>Kit Sacola</b>
                        <small>{kitConfigurado ? `Brinde · ${kitNomes.join(' + ')}` : 'Brinde · Toque para configurar'}</small>
                      </div>
                    </button>
                    <div className="mz-stepper" aria-label="Quantidade de Kit Sacola">
                      <button
                        type="button"
                        aria-label="Remover um Kit Sacola"
                        disabled={!kitConfigurado || kitSacolaQtd <= 1}
                        style={(!kitConfigurado || kitSacolaQtd <= 1) ? { opacity: 0.35, color: '#9ca3af', cursor: 'not-allowed' } : undefined}
                        onClick={() => setKitSacolaQtd((q) => Math.max(1, q - 1))}
                      >−</button>
                      <span>{kitSacolaQtd}</span>
                      <button type="button" aria-label="Adicionar um Kit Sacola" onClick={() => kitConfigurado ? setKitSacolaQtd((q) => q + 1) : setKitModalAberto(true)}>+</button>
                    </div>
                  </div>
                </div>
                {modo === 'agendada' ? (
                  <>
                    <SeletorData rotulo="Data da entrega" id="encomenda.data" valor={dataEntrega} min={dataMinimaEncomenda} required onChange={setDataEntrega} />
                    <Campo rotulo="Observações" id="encomenda.observacoes" valor={observacoes} onChange={setObservacoes} />
                  </>
                ) : (
                  <>
                    <SeletorData rotulo="Data da venda" id="venda.data" valor={hoje} disabled onChange={() => undefined} />
                    <Campo rotulo="Desconto (R$)" id="venda.desconto" valor={desconto} onChange={setDesconto} mascara="dinheiro" />
                  </>
                )}
                {descontoCents > subtotal && <p className="notice error" role="alert">O desconto não pode ser maior que o subtotal.</p>}
              </div>
            )}

            {modo === 'agora' && itens.length > 0 && (
              <div className="sg approved-payment" role="group" aria-label="Forma de pagamento">
                {FORMAS.map(([value, label]) => (
                  <button key={value} type="button" className={forma === value ? 'a' : ''} onClick={() => setForma(value)}>
                    {label}
                  </button>
                ))}
              </div>
            )}

            {itens.length > 0 && (
              <div className="cd mz-sale-totals" role="region" aria-label="Resumo do carrinho">
                <div className="mz-total-row"><span>Subtotal ({qtdTotal} un)</span><span>{formatBRL(subtotal)}</span></div>
                <div className="mz-total-row"><span>Desconto</span><span>{formatBRL(modo === 'agora' ? descontoCents : 0)}</span></div>
                <div className="mz-total-row"><span>Taxas</span><span>{formatBRL(taxaCents)}</span></div>
                <div className="mz-total-row grand"><span>Total</span><b>{formatBRL(total)}</b></div>
                <button
                  type="button"
                  className="bt mz-btn-dark"
                  data-testid="venda.finalizar"
                  disabled={salvando || !clienteId || (modo === 'agora' && (!forma || descontoCents > subtotal))
                    || (modo === 'agendada' && (!dataEntrega || dataEntrega < dataMinimaEncomenda))}
                  onClick={() => void finalizar()}
                >
                  <Icon name="cart" size={17} />
                  <span>{salvando ? 'Salvando...' : modo === 'agora' ? 'Finalizar Venda' : editandoEncomendaId ? 'Atualizar Encomenda' : 'Agendar Venda'}</span>
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {kitModalAberto && (
        <div className="alert-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setKitModalAberto(false) }}>
          <section className="alert-dialog form-dialog" role="dialog" aria-modal="true" aria-labelledby="kit-sacola-titulo">
            <FecharModal onClick={() => setKitModalAberto(false)} />
            <h2 id="kit-sacola-titulo">Kit Sacola (brinde)</h2>
            <p className="sb">Insumos baixados apenas quando a venda for concretizada (ou na entrega da encomenda), sem alterar o preço ao cliente.</p>
            <Selecao rotulo="Sacola (1 por kit)" id="venda.kit-sacola-id" valor={kitSacolaId} onChange={setKitSacolaId}
              opcoes={[['', 'Não usar'], ...base.insumos.filter((i) => i.tipo === 'embalagem').map((i) => [i.id, i.nome] as [string, string])]} />
            <Selecao rotulo="Rótulo 1" id="venda.kit-adesivo1-id" valor={kitAdesivo1Id} onChange={setKitAdesivo1Id}
              opcoes={[['', 'Não usar'], ...base.insumos.filter((i) => i.tipo === 'rotulo' && i.id !== kitAdesivo2Id).map((i) => [i.id, i.nome] as [string, string])]} />
            <Selecao rotulo="Rótulo 2" id="venda.kit-adesivo2-id" valor={kitAdesivo2Id} onChange={setKitAdesivo2Id}
              opcoes={[['', 'Não usar'], ...base.insumos.filter((i) => i.tipo === 'rotulo' && i.id !== kitAdesivo1Id).map((i) => [i.id, i.nome] as [string, string])]} />
            <div className="alert-actions">
              <button className="bt o" type="button" onClick={() => setKitModalAberto(false)}>Cancelar</button>
              <button className="bt mz-btn-dark" type="button" disabled={salvandoKit} onClick={async () => {
                setSalvandoKit(true)
                try {
                  const updates = {
                    kit_sacola_sacola_id: kitSacolaId,
                    kit_sacola_adesivo1_id: kitAdesivo1Id,
                    kit_sacola_adesivo2_id: kitAdesivo2Id,
                  }
                  await salvarConfig(db, updates)
                  setBase((atual) => atual ? { ...atual, config: { ...atual.config, ...updates } } : atual)
                  const temKit = Boolean(kitSacolaId || kitAdesivo1Id || kitAdesivo2Id)
                  if (temKit && itens.length > 0 && kitSacolaQtd === 0) setKitSacolaQtd(1)
                  if (!temKit) setKitSacolaQtd(0)
                  setKitModalAberto(false)
                } catch (e) {
                  setErro(e instanceof Error ? e.message : String(e))
                } finally {
                  setSalvandoKit(false)
                }
              }}>{salvandoKit ? 'Salvando...' : 'Salvar'}</button>
            </div>
          </section>
        </div>
      )}

      {motivoEstoquePendente && (
        <div className="alert-overlay">
          <section className="alert-dialog stock-modal" role="alertdialog" aria-modal="true" aria-labelledby="motivo-estoque-titulo">
            <FecharModal onClick={() => { setMotivoEstoquePendente(''); setMotivoEstoque('') }} />
            <h2 id="motivo-estoque-titulo">{modo === 'agendada' ? 'Confirmar pedido com estoque zerado ou negativo' : 'Confirmar venda com estoque zerado ou negativo'}</h2>
            <p className="notice error">{motivoEstoquePendente}</p>
            <Campo rotulo="Motivo" id="venda.motivo-estoque" valor={motivoEstoque} onChange={setMotivoEstoque} />
            <div className="alert-actions">
              <button className="bt o" type="button" onClick={() => { setMotivoEstoquePendente(''); setMotivoEstoque('') }}>Cancelar</button>
              <button className="bt" type="button" disabled={!motivoEstoque.trim() || salvando} onClick={() => { setMotivoEstoquePendente(''); void finalizar(motivoEstoque.trim()) }}>
                {modo === 'agendada' ? 'Agendar pedido' : 'Confirmar venda'}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
