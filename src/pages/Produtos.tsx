import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useDb } from '../data/DbContext'
import { carregarBase, custoTotalPorUnidade, type Base } from '../data/calculos'
import { excluirProduto, salvarProduto, type VarianteRow } from '../data/repos'
import { formatBRL } from '../domain/money'
import { filtrarNumeroSemMascara } from '../domain/inputMask'
import { ajustarEstoque } from '../data/phase2'
import { AlertaConclusao, BarraBusca, Campo, ConfirmacaoAcao, ContadorResultados, EstadoVazio, FecharModal, focarCampo, Icon, Selecao, useModalAcessivel } from './ui'

interface Linha {
  id?: string
  nome: string
  unidades: number
  pesoG: number | null
  volumeMl: number | null
  embalagemInsumoId: string | null
  rotuloInsumoId: string | null
  componentes: { insumoId: string; quantidade: number }[]
  precoCents: number
}

const NENHUM = 'nenhum'
const opcoesInsumo = (base: Base, tipos: string[]) => [
  [NENHUM, 'Sem cadastro de insumo'],
  ...base.insumos.filter((item) => tipos.includes(item.tipo)).map((item) => [item.id, item.nome]),
] as [string, string][]

export default function Produtos() {
  const db = useDb()
  const location = useLocation()
  const navigate = useNavigate()
  const [base, setBase] = useState<Base | null>(null)
  const [nome, setNome] = useState('')
  const [rec, setRec] = useState('')
  const [linhas, setLinhas] = useState<Linha[]>([])
  const [vn, setVn] = useState('')
  const [un, setUn] = useState('')
  const [peso, setPeso] = useState('')
  const [volume, setVolume] = useState('')
  const [embalagem, setEmbalagem] = useState('')
  const [rotulo, setRotulo] = useState('')
  const [qtdEmbalagem, setQtdEmbalagem] = useState('1')
  const [qtdRotulo, setQtdRotulo] = useState('1')
  const [componentesExtras, setComponentesExtras] = useState<{ insumoId: string; quantidade: number }[]>([])
  const [preco, setPreco] = useState('')
  const [editando, setEditando] = useState<string | null>(null)
  const [editandoLinha, setEditandoLinha] = useState<number | null>(null)
  const [erro, setErro] = useState('')
  const [confirmacao, setConfirmacao] = useState('')
  const [orientacao, setOrientacao] = useState('')
  const [formAberto, setFormAberto] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [acoesEstoqueAbertas, setAcoesEstoqueAbertas] = useState<string | null>(null)
  const [paginaVariante, setPaginaVariante] = useState(1)
  const [produtoPendente, setProdutoPendente] = useState<{ id: string; nome: string } | null>(null)
  const [movimentoPendente, setMovimentoPendente] = useState<{ variante: VarianteRow; perda: boolean } | null>(null)
  const [varianteModalAberta, setVarianteModalAberta] = useState(false)
  const [quantidadeMovimento, setQuantidadeMovimento] = useState('')
  const [motivoMovimento, setMotivoMovimento] = useState('')
  const [busca, setBusca] = useState('')
  const [limiteLista, setLimiteLista] = useState(12)

  const carregar = useCallback(async () => {
    const b = await carregarBase(db)
    setBase(b)
  }, [db])
  useEffect(() => {
    void carregar().catch((e) => setErro(e instanceof Error ? e.message : String(e)))
  }, [carregar])
  useEffect(() => { if (location.hash === '#produto-form') setFormAberto(true) }, [location.hash])
  useEffect(() => {
    if (!base || !rec) return
    const receitaSelecionada = base.receitas.find((item) => item.id === rec)
    if (!receitaSelecionada) return
    const margem = Number(base.config.margem_padrao || 40) / 100
    setLinhas((atuais) => atuais.map((linha) => {
      const unidades = receitaSelecionada.rendimento_unidade === 'g'
        ? linha.pesoG ?? 0
        : receitaSelecionada.rendimento_unidade === 'ml'
          ? linha.volumeMl ?? 0
          : linha.unidades
      const custoReceita = custoTotalPorUnidade(receitaSelecionada, base) * unidades
      const custoEmb = linha.componentes.reduce((total, componente) =>
        total + (base.insumos.find((insumo) => insumo.id === componente.insumoId)?.custo_medio ?? 0) * componente.quantidade, 0)
      const custo = Math.round(custoReceita + custoEmb)
      const novoPreco = custo > 0
        ? Math.round(custo * (1 + margem))
        : linha.precoCents
      return novoPreco === linha.precoCents ? linha : { ...linha, precoCents: novoPreco }
    }))
  }, [base, rec])
  useModalAcessivel(Boolean(produtoPendente), () => setProdutoPendente(null), '#produto-confirmar-exclusao')
  useModalAcessivel(Boolean(movimentoPendente), () => setMovimentoPendente(null), '#produto-movimento-dialog')
  useModalAcessivel(Boolean(acoesEstoqueAbertas), () => setAcoesEstoqueAbertas(null), '#produto-stock-picker')
  useModalAcessivel(varianteModalAberta, () => setVarianteModalAberta(false), '#produto-variante-dialog')
  useModalAcessivel(formAberto, limpar, '#produto-form')
  if (!base) return erro
    ? <p className="notice error" role="alert">{erro}</p>
    : <p className="notice" role="status">Carregando produtos...</p>

  const margem = Number(base.config.margem_padrao || 40) / 100
  const receita = base.receitas.find((r) => r.id === rec)
  const medidaFisica = receita?.rendimento_unidade === 'g' || receita?.rendimento_unidade === 'ml'
  const quantidadeCusto = medidaFisica
    ? receita?.rendimento_unidade === 'ml' ? Number(volume) : Number(peso)
    : Number(un)
  const custoPacote = receita && quantidadeCusto > 0
    ? custoTotalPorUnidade(receita, base) * quantidadeCusto
    : 0
  const componentesRascunho = [
    ...(embalagem && embalagem !== NENHUM ? [{ insumoId: embalagem, quantidade: Number(qtdEmbalagem) }] : []),
    ...(rotulo && rotulo !== NENHUM ? [{ insumoId: rotulo, quantidade: Number(qtdRotulo) }] : []),
    ...componentesExtras.filter((item) => item.insumoId && item.insumoId !== NENHUM),
  ]
  const embalagemCents = componentesRascunho.reduce((sum, componente) => sum + (base.insumos.find((item) => item.id === componente.insumoId)?.custo_medio ?? 0), 0)
  const custoTotalPacote = custoPacote + embalagemCents
  const custoTotalCentavosExibido = Math.round(custoTotalPacote)
  const sugerido = custoTotalCentavosExibido > 0
    ? Math.round(custoTotalCentavosExibido * (1 + margem))
    : 0

  function limpar() {
    setFormAberto(false)
    if (location.hash === '#produto-form') navigate(`${location.pathname}${location.search}`, { replace: true })
    setNome('')
    setRec('')
    setLinhas([])
    setVn('')
    setUn('')
    setPeso('')
    setVolume('')
    setEmbalagem('')
    setRotulo('')
    setQtdEmbalagem('1')
    setQtdRotulo('1')
    setComponentesExtras([])
    setPreco('')
    setEditando(null)
    setEditandoLinha(null)
    setErro('')
    setOrientacao('')
  }

  const editar = (produto: { id: string; nome: string; receitaId: string; variantes: VarianteRow[] }) => {
    setFormAberto(true)
    const unidadeReceita = base?.receitas.find((recipe) => recipe.id === produto.receitaId)?.rendimento_unidade
    setEditando(produto.id)
    setNome(produto.nome)
    setRec(produto.receitaId)
    setEditandoLinha(null)
    setVn('')
    setUn('1')
    setPeso('')
    setVolume('')
    setEmbalagem('')
    setRotulo('')
    setQtdEmbalagem('1')
    setQtdRotulo('1')
    setComponentesExtras([])
    setPreco('')
    setLinhas(produto.variantes.map((v) => ({
      id: v.id,
      nome: v.nome,
      unidades: v.unidades_por_pacote,
      pesoG: v.peso_g,
      volumeMl: v.volume_ml ?? (unidadeReceita === 'ml' ? v.peso_g : null),
      embalagemInsumoId: v.embalagem_insumo_id,
      rotuloInsumoId: v.rotulo_insumo_id,
      componentes: v.componentes?.map((componente) => ({ insumoId: componente.insumo_id, quantidade: componente.quantidade }))
        ?? [v.embalagem_insumo_id, v.rotulo_insumo_id].filter((id): id is string => Boolean(id)).map((insumoId) => ({ insumoId, quantidade: 1 })),
      precoCents: v.preco_cents,
    })))
    setErro('')
    setConfirmacao('')
    setOrientacao('')
    document.getElementById('produto-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    focarCampo('produto.nome')
  }

  const adicionar = () => {
    const medidaValida = Boolean(receita) && (receita?.rendimento_unidade === 'g'
      ? Number(peso) > 0
      : receita?.rendimento_unidade === 'ml'
        ? Number(volume) > 0
        : true)
    if (!vn.trim() || vn.trim().length > 200 || !medidaValida || !(Number(preco) > 0)) return
    const pesoNumero = Number(peso)
    const volumeNumero = Number(volume)
    const variante: Linha = {
      nome: vn.trim(),
      unidades: Number.isInteger(Number(un)) && Number(un) > 0 ? Number(un) : 1,
      pesoG: receita?.rendimento_unidade === 'g' && pesoNumero > 0 ? pesoNumero : null,
      volumeMl: receita?.rendimento_unidade === 'ml' && volumeNumero > 0 ? volumeNumero : null,
      embalagemInsumoId: !embalagem || embalagem === NENHUM ? null : embalagem,
      rotuloInsumoId: !rotulo || rotulo === NENHUM ? null : rotulo,
      componentes: componentesRascunho,
      precoCents: Math.round(Number(preco) * 100),
    }
    setLinhas((anteriores) => editandoLinha == null
      ? [...anteriores, variante]
      : anteriores.map((linha, index) => index === editandoLinha ? { ...variante, id: linha.id } : linha))
    setEditandoLinha(null)
    setVn('')
    setUn('')
    setPeso('')
    setVolume('')
    setEmbalagem('')
    setRotulo('')
    setComponentesExtras([])
    setPreco('')
  }

  const editarLinha = (index: number) => {
    const linha = linhas[index]
    setEditandoLinha(index)
    setVn(linha.nome)
    setUn(String(linha.unidades))
    setPeso(linha.pesoG == null ? '' : String(linha.pesoG))
    setVolume(linha.volumeMl == null ? '' : String(linha.volumeMl))
    const embalagemCadastrada = linha.componentes.find((c) => base?.insumos.some((i) => i.id === c.insumoId && i.tipo === 'embalagem'))
    const rotuloCadastrado = linha.componentes.find((c) => base?.insumos.some((i) => i.id === c.insumoId && i.tipo === 'rotulo'))
    setEmbalagem(embalagemCadastrada?.insumoId ?? '')
    setRotulo(rotuloCadastrado?.insumoId ?? '')
    setQtdEmbalagem(String(embalagemCadastrada?.quantidade ?? 1))
    setQtdRotulo(String(rotuloCadastrado?.quantidade ?? 1))
    setComponentesExtras(linha.componentes.filter((c) => c !== embalagemCadastrada && c !== rotuloCadastrado))
    setPreco((linha.precoCents / 100).toFixed(2))
    setVarianteModalAberta(true)
  }

  const salvar = async () => {
    if (!nome.trim() || !rec || !linhas.length || salvando) return
    const atualizando = Boolean(editando)
    setSalvando(true)
    setErro('')
    try {
      await salvarProduto(db, {
        id: editando ?? undefined,
        nome,
        receitaId: rec,
        variantes: linhas,
      })
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e))
      return
    } finally {
      setSalvando(false)
    }
    limpar()
    setConfirmacao(atualizando ? 'Produto atualizado.' : 'Produto salvo.')
    try {
      await carregar()
    } catch (e) {
      setErro(`Produto salvo, mas não foi possível atualizar a lista: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  const produtos = Array.from(new Map(base.variantes.map((v) => [
    v.produto_id,
    { id: v.produto_id, nome: v.produto_nome, receitaId: v.receita_id, variantes: base.variantes.filter((item) => item.produto_id === v.produto_id) },
  ])).values())
  const termoProdutos = busca.trim().toLocaleLowerCase('pt-BR')
  const produtosFiltrados = termoProdutos
    ? produtos.filter((produto) => produto.nome.toLocaleLowerCase('pt-BR').includes(termoProdutos)
      || produto.variantes.some((variante) => variante.nome.toLocaleLowerCase('pt-BR').includes(termoProdutos)))
    : produtos
  const produtosVisiveis = produtosFiltrados.slice(0, limiteLista)
  const produtoAcoes = produtos.find((produto) => produto.id === acoesEstoqueAbertas)
  const variantesFiltradas = produtoAcoes?.variantes ?? []
  const totalPaginasVariantes = Math.max(1, Math.ceil(variantesFiltradas.length / 6))
  const variantesPagina = variantesFiltradas.slice((paginaVariante - 1) * 6, paginaVariante * 6)
  const medidaValida = Boolean(receita) && (receita?.rendimento_unidade === 'g'
    ? Number(peso) > 0
    : receita?.rendimento_unidade === 'ml'
      ? Number(volume) > 0
      : true)
  const abrirMovimento = (variant: VarianteRow, perda = false) => {
    setAcoesEstoqueAbertas(null)
    setMovimentoPendente({ variante: variant, perda })
    setQuantidadeMovimento('')
    setMotivoMovimento('')
    setErro('')
  }

  const fecharMovimento = () => {
    setMovimentoPendente(null)
    setQuantidadeMovimento('')
    setMotivoMovimento('')
  }

  const ajustarVariante = async () => {
    if (!movimentoPendente) return
    const { variante, perda } = movimentoPendente
    if (Number(variante.estoque_atual ?? 0) < 0) {
      setErro('O saldo atual deve ser ajustado para zero antes de registrar movimentações.')
      return
    }
    const amount = Number(quantidadeMovimento.replace(',', '.'))
    if (!Number.isFinite(amount) || amount <= 0) {
      setErro('Informe uma quantidade maior que zero.')
      return
    }
    if (!Number.isInteger(amount) || amount > 999999) {
      setErro('Informe uma quantidade inteira de até 999999.')
      return
    }
    if (perda && amount > Number(variante.estoque_atual ?? 0)) {
      setErro('A perda não pode ser maior que o saldo atual.')
      return
    }
    const quantity = perda ? -amount : amount
    const reason = motivoMovimento.trim()
    if (perda && !reason) {
      setErro('Informe o motivo da movimentação.')
      return
    }
    try {
      await ajustarEstoque(db, {
        tipo: 'variante', id: variante.id, quantidade: quantity, motivo: reason,
        operacao: perda ? 'perda' : 'producao',
      })
      fecharMovimento()
      await carregar()
      setErro('')
      setConfirmacao(perda ? 'Perda registrada.' : 'Produção registrada.')
    } catch (error) {
      setErro(error instanceof Error ? error.message : String(error))
    }
  }

  const quantidadeMovimentoNumero = Number(quantidadeMovimento.replace(',', '.'))
  const quantidadeMovimentoValida = quantidadeMovimento.trim()
    && Number.isFinite(quantidadeMovimentoNumero)
    && Number.isInteger(quantidadeMovimentoNumero)
    && quantidadeMovimentoNumero > 0
    && quantidadeMovimentoNumero <= 999999
  const saldoAtualMovimento = Number(movimentoPendente?.variante.estoque_atual ?? 0)
  const saldoProjetadoMovimento = movimentoPendente
    ? saldoAtualMovimento + (movimentoPendente.perda ? -quantidadeMovimentoNumero : quantidadeMovimentoNumero)
    : Number.NaN
  const perdaValida = !movimentoPendente?.perda || quantidadeMovimentoNumero <= saldoAtualMovimento

  const excluir = async () => {
    if (!produtoPendente) return
    const selecionado = produtoPendente
    setProdutoPendente(null)
    try {
      await excluirProduto(db, selecionado.id)
      await carregar()
      if (editando === selecionado.id) limpar()
      setErro('')
      setConfirmacao('Produto removido. Os dados foram preservados.')
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <>
      <Link className="back-link" to="/mais">‹ Mais</Link>
      <h1>Produtos à venda</h1>
      <p className="sb">Ligue cada receita às embalagens, rótulos e preços</p>
      <div className="cd">
        <div className="section-heading"><h2>Seus produtos</h2><ContadorResultados quantidade={produtosFiltrados.length} entidade="produto" /></div>
        <BarraBusca value={busca} onChange={(value) => { setBusca(value); setLimiteLista(12) }} placeholder="Buscar produto ou variante..." label="Buscar produto" />
        {!produtosFiltrados.length && <EstadoVazio
          titulo={produtos.length ? 'Nenhum produto encontrado' : 'Nenhum produto cadastrado'}
          descricao={produtos.length ? 'Tente buscar por outro nome.' : 'Cadastre uma receita antes de criar produtos.'}
          icon="box"
        />}
        {produtosVisiveis.map((produto) => (
          <div className="product-row" key={produto.id}>
            <span className="ic" aria-hidden="true"><Icon name="box" /></span>
            <div className="product-row-content"><b className="product-name" title={produto.nome}>{produto.nome}</b>{produto.variantes.map((variant) => (
              <div className="variant-stock" key={variant.id}>
                <small>{variant.nome} · {formatBRL(variant.preco_cents)} · Saldo {variant.estoque_atual ?? 0}</small>
              </div>
            ))}</div>
            <div className="product-row-actions">
            <button className="lk icon-action" aria-label={`Editar ${produto.nome}`} onClick={() => editar(produto)}><Icon name="edit" /></button>
            <button className="lk icon-action" aria-label={`Excluir ${produto.nome}`} onClick={() => setProdutoPendente({ id: produto.id, nome: produto.nome })}><Icon name="trash" /></button>
            <button className="lk icon-action product-stock-toggle" type="button" aria-label={`Mais ações de estoque para ${produto.nome}`} title="Ações de estoque"
              aria-expanded={acoesEstoqueAbertas === produto.id}
              onClick={() => {
                setPaginaVariante(1)
                setAcoesEstoqueAbertas((aberta) => aberta === produto.id ? null : produto.id)
              }}>
              <Icon name="add" />
            </button>
            </div>
          </div>
        ))}
        {produtosFiltrados.length > produtosVisiveis.length && (
          <button className="bt o list-load-more" type="button" onClick={() => setLimiteLista((limite) => limite + 12)}>
            Carregar mais produtos
          </button>
        )}
      </div>
      {produtoAcoes && <div className="alert-overlay" onMouseDown={(event) => {
        if (event.target === event.currentTarget) setAcoesEstoqueAbertas(null)
      }}>
        <section id="produto-stock-picker" className="alert-dialog product-stock-picker" role="dialog" aria-modal="true" aria-labelledby="produto-stock-picker-title" tabIndex={-1}>
          <FecharModal onClick={() => setAcoesEstoqueAbertas(null)} />
          <h2 id="produto-stock-picker-title">Ações de estoque</h2>
          <p className="product-stock-picker-subtitle"><b>{produtoAcoes.nome}</b><br />Selecione a variante que deseja produzir.</p>
          <div className="product-stock-picker-list">
            {variantesPagina.map((variant) => <div className="product-stock-picker-item" key={variant.id}>
              <div><b>{variant.nome}</b><small>Saldo: {variant.estoque_atual ?? 0} un · {formatBRL(variant.preco_cents)}</small></div>
              <div className="product-stock-picker-actions">
                <button className="bt o" type="button" onClick={() => abrirMovimento(variant)}>Registrar produção</button>
                <button className="bt danger-button" type="button" onClick={() => abrirMovimento(variant, true)}>Registrar perda</button>
              </div>
            </div>)}
            {!variantesPagina.length && <p className="notice">Nenhuma variante encontrada.</p>}
          </div>
          {totalPaginasVariantes > 1 && <div className="product-stock-pagination">
            <button className="lk" type="button" disabled={paginaVariante === 1} onClick={() => setPaginaVariante((pagina) => pagina - 1)}>Anterior</button>
            <span>Página {paginaVariante} de {totalPaginasVariantes}</span>
            <button className="lk" type="button" disabled={paginaVariante === totalPaginasVariantes} onClick={() => setPaginaVariante((pagina) => pagina + 1)}>Próxima</button>
          </div>}
        </section>
      </div>}
      <AlertaConclusao mensagem={confirmacao} onConcluir={() => setConfirmacao('')} />
      {produtoPendente && <ConfirmacaoAcao
        id="produto-confirmar-exclusao"
        titulo="Remover produto?"
        mensagem={`O produto ${produtoPendente.nome} deixará de aparecer nos cadastros. Os dados e as variantes serão preservados.`}
        confirmar="Remover"
        perigosa
        onCancelar={() => setProdutoPendente(null)}
        onConfirmar={() => void excluir()}
      />}
      {movimentoPendente && <div className="alert-overlay" onMouseDown={(event) => {
        if (event.target === event.currentTarget) fecharMovimento()
      }}>
        <section id="produto-movimento-dialog" className="alert-dialog stock-modal" role="dialog" aria-modal="true" aria-labelledby="produto-movimento-title" tabIndex={-1}>
          <FecharModal onClick={fecharMovimento} />
          <span className="alert-icon"><Icon name={movimentoPendente.perda ? 'trash' : 'stock'} size={26} /></span>
          <h2 id="produto-movimento-title">{movimentoPendente.perda ? 'Registrar perda' : 'Registrar produção'}</h2>
          <p><b>{movimentoPendente.variante.nome}</b><br />Saldo atual: {movimentoPendente.variante.estoque_atual ?? 0} un</p>
          <label className="stock-modal-field">
            <span>Quantidade</span>
            <input autoFocus type="text" inputMode="numeric" value={quantidadeMovimento} maxLength={6} onChange={(event) => {
              setQuantidadeMovimento(filtrarNumeroSemMascara(event.target.value, false, 6))
              setErro('')
            }} />
          </label>
          <label className="stock-modal-field">
            <span>Motivo {movimentoPendente.perda ? '(obrigatório)' : '(opcional)'}</span>
            <input type="text" value={motivoMovimento} maxLength={100} onChange={(event) => setMotivoMovimento(event.target.value)} placeholder={movimentoPendente.perda ? 'Ex.: produto vencido' : 'Ex.: produção do dia'} />
          </label>
          <p id="produto-saldo-previsto" className={`stock-balance-preview${perdaValida ? '' : ' error'}`}>
            Saldo atual: <b>{saldoAtualMovimento}</b>{quantidadeMovimentoValida ? <>
              {' '}{movimentoPendente.perda ? '-' : '+'}{' '}<b>{quantidadeMovimentoNumero}</b>{' = '}<b>{saldoProjetadoMovimento}</b> un
            </> : ' un'}
          </p>
          {saldoAtualMovimento < 0 && <p className="notice error" role="alert">O saldo atual deve ser zero antes de adicionar ou registrar perda.</p>}
          {saldoAtualMovimento >= 0 && movimentoPendente.perda && quantidadeMovimentoValida && !perdaValida &&
            <p className="notice error" role="alert">A perda não pode deixar o saldo menor que zero.</p>}
          {erro && <p className="notice error" role="alert">{erro}</p>}
          <div className="alert-actions">
            <button className="bt o" type="button" onClick={fecharMovimento}>Cancelar</button>
            <button className="bt" type="button" disabled={saldoAtualMovimento < 0 || !quantidadeMovimentoValida || (movimentoPendente.perda && !motivoMovimento.trim()) || !perdaValida} onClick={() => void ajustarVariante()}>
              {movimentoPendente.perda ? 'Registrar perda' : 'Registrar Produção'}
            </button>
          </div>
        </section>
      </div>}
      {formAberto && <div className="alert-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) limpar() }}><section className="add-dialog form-dialog" id="produto-form" role="dialog" aria-modal="true" aria-labelledby="produto-form-title">
        <FecharModal onClick={limpar} />
        <h2 id="produto-form-title">{editando ? 'Editar produto' : 'Novo produto'}</h2>
        {erro && <p className="notice error" role="alert">{erro}</p>}
        <Campo rotulo="Nome do produto" id="produto.nome" valor={nome} onChange={setNome} placeholder="Ex.: Amanteigado de chocolate 100g" limite={200} minLength={1} required />
        {base.receitas.length === 0
          ? <p className="notice">Cadastre uma receita na aba Receitas antes de criar produtos.</p>
          : <Selecao rotulo="Receita" id="produto.receita" valor={rec} onChange={(id) => {
            if (editando && id !== rec) {
              setLinhas([])
              setEditandoLinha(null)
              setVn('')
              setPreco('')
              setPeso('')
              setVolume('')
              setEmbalagem('')
              setRotulo('')
              setOrientacao('Receita alterada. Recrie as variantes para manter o peso ou volume compatível.')
            }
            setUn('1')
            setRec(id)
          }} opcoes={base.receitas.map((r) => [r.id, `${r.nome} · ${r.rendimento_qtd} ${r.rendimento_unidade}`])} required />}
        {orientacao && <p className="notice" role="status">{orientacao}</p>}
        <div className="product-variants-block">
          <div className="product-variants-heading">
            <div>
              <b>Variantes do produto</b>
              <small>{linhas.length ? `${linhas.length} cadastrada${linhas.length === 1 ? '' : 's'}` : 'Nenhuma variante cadastrada'}</small>
            </div>
          </div>
          <div className="product-variants-list">
            {linhas.map((linha, index) => (
              <div className="r product-variant-row" key={linha.id ?? `novo-${index}`}>
                <div className="product-variant-info"><b>{linha.nome}</b><small>{linha.pesoG ? `${linha.pesoG} g` : linha.volumeMl ? `${linha.volumeMl} ml` : `${linha.unidades} un`} · {formatBRL(linha.precoCents)}</small></div>
                <div className="row-actions">
                  <button className="lk icon-action" aria-label={`Editar variante ${linha.nome}`} onClick={() => editarLinha(index)}><Icon name="edit" /></button>
                  <button className="lk icon-action" aria-label={`Remover variante ${linha.nome}`} onClick={() => {
                    setLinhas((anteriores) => anteriores.filter((_, i) => i !== index))
                    if (editandoLinha === index) {
                      setEditandoLinha(null)
                      setVn('')
                      setPreco('')
                      setPeso('')
                      setVolume('')
                    }
                    else if (editandoLinha != null && editandoLinha > index) setEditandoLinha(editandoLinha - 1)
                  }}><Icon name="trash" /></button>
                </div>
              </div>
            ))}
          </div>
          <button className="bt o product-add-variant" type="button" onClick={() => {
            setEditandoLinha(null)
            setVn('')
            setUn('1')
            setPeso('')
            setVolume('')
            setEmbalagem('')
            setRotulo('')
            setPreco('')
            setVarianteModalAberta(true)
          }}>Adicionar variante</button>
        </div>
        <div className="product-form-actions">
          <div className="product-save-action">
            {editando && <button className="bt o" type="button" onClick={limpar}>Cancelar</button>}
            <button className="bt" type="button" disabled={!nome.trim() || nome.trim().length > 200 || !rec || linhas.length === 0 || salvando} data-testid="produto.salvar" onClick={salvar}>
              {salvando ? 'Salvando...' : editando ? 'Salvar' : 'Salvar'}
            </button>
          </div>
        </div>
      </section></div>}
      {varianteModalAberta && <div className="alert-overlay" onMouseDown={(event) => {
        if (event.target === event.currentTarget) setVarianteModalAberta(false)
      }}>
        <section id="produto-variante-dialog" className="alert-dialog product-variant-dialog" role="dialog" aria-modal="true" aria-labelledby="produto-variante-title" tabIndex={-1}>
          <FecharModal onClick={() => setVarianteModalAberta(false)} />
          <h2 id="produto-variante-title">{editandoLinha == null ? 'Nova variante' : 'Editar variante'}</h2>
          <Campo rotulo="Nome da variante" id="produto.variante" valor={vn} onChange={setVn} placeholder="Ex.: Unidade com 10 itens" limite={200} minLength={1} required />
          <div className="g">
            {receita?.rendimento_unidade === 'g' && <Campo rotulo="Peso da receita por unidade (g)" id="produto.peso" valor={peso} onChange={setPeso} mascara="quantidade" />}
            {receita?.rendimento_unidade === 'ml' && <Campo rotulo="Volume da receita por unidade (ml)" id="produto.volume" valor={volume} onChange={setVolume} mascara="quantidade" />}
            <Campo rotulo="Preço de venda (R$)" id="produto.preco" valor={preco} onChange={setPreco} mascara="dinheiro" />
          </div>
          <div className="g">
            <Selecao rotulo="Embalagem (opcional)" id="produto.insumo-embalagem" valor={embalagem} onChange={setEmbalagem} opcoes={opcoesInsumo(base, ['embalagem'])} />
            {embalagem && embalagem !== NENHUM && <Campo rotulo="Quantidade estimada" id="produto.embalagem.quantidade" valor={qtdEmbalagem} onChange={setQtdEmbalagem} mascara="quantidade" />}
            <Selecao rotulo="Rótulo (opcional)" id="produto.insumo-rotulo" valor={rotulo} onChange={setRotulo} opcoes={opcoesInsumo(base, ['rotulo'])} />
            {rotulo && rotulo !== NENHUM && <Campo rotulo="Quantidade estimada" id="produto.rotulo.quantidade" valor={qtdRotulo} onChange={setQtdRotulo} mascara="quantidade" />}
          </div>
          <button type="button" className="bt o" onClick={() => setComponentesExtras((items) => [...items, { insumoId: '', quantidade: 1 }])}>Adicionar outro componente</button>
          {componentesExtras.map((item, index) => <div className="g" key={index}>
            <Selecao rotulo="Outra embalagem ou rótulo" id={`produto.componente.${index}`} valor={item.insumoId} onChange={(insumoId) => setComponentesExtras((items) => items.map((value, i) => i === index ? { ...value, insumoId } : value))}
              opcoes={[[NENHUM, 'Selecione'], ...base.insumos.filter((insumo) => ['embalagem', 'rotulo'].includes(insumo.tipo)).map((insumo) => [insumo.id, insumo.nome] as [string, string])]} />
            <Campo rotulo="Quantidade estimada por unidade" id={`produto.componente.qtd.${index}`} valor={item.quantidade} onChange={(value) => setComponentesExtras((items) => items.map((entry, i) => i === index ? { ...entry, quantidade: Number(value) } : entry))} mascara="quantidade" />
            <button type="button" className="bt o" onClick={() => setComponentesExtras((items) => items.filter((_, i) => i !== index))}>Remover</button>
          </div>)}
          {custoTotalPacote > 0 && <p className="cost-hint">Custo estimado: {formatBRL(custoTotalPacote)} · preço sugerido (custo + {Number(base.config.margem_padrao || 40)}%): {formatBRL(sugerido)}</p>}
          {sugerido > 0 && <button className="bt o" type="button" onClick={() => setPreco((sugerido / 100).toFixed(2))}>Usar preço sugerido</button>}
          <div className="alert-actions">
            <button className="bt o" type="button" onClick={() => setVarianteModalAberta(false)}>Cancelar</button>
            <button className="bt" type="button" onClick={() => {
              adicionar()
              setVarianteModalAberta(false)
            }} disabled={!vn.trim() || vn.trim().length > 200 || !medidaValida || !(Number(preco) > 0)} data-testid="produto.adicionar-embalagem">
              {editandoLinha == null ? 'Adicionar' : 'Salvar'}
            </button>
          </div>
        </section>
      </div>}
    </>
  )
}
