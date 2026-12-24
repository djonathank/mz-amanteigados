import { useEffect, useState } from 'react'
import { useDb } from '../data/DbContext'
import { criarPdf } from '../data/pdf'
import { gerarCsv, type RelatorioTabela } from '../data/reports'
import { formatBRL, formatBRLUnitario } from '../domain/money'
import { capitalizarNome } from '../domain/text'
import { formatBRDate, localDateAfterIso, localDateStartIso, localDateString } from '../domain/date'
import { AppBar } from './BrandArt'
import { CarregandoLinhas, EstadoVazio, ModalOpcoes, SeletorData } from './ui'

interface ResumoRow {
  vendas: number; total_cents: number; pagas_cents: number; pendentes_cents: number; lucro_cents: number
}
interface ProdutoRow { nome: string; unidades: number; faturamento_cents: number; lucro_cents: number }
interface ClienteRow { nome: string; vendas: number; faturamento_cents: number }
interface CustoRow { tipo: string; insumo: string; data: string; quantidade: number; custo_unit_cents: number; total_cents: number; unidade: string }
interface MesRow { mes: string; total_cents: number }

const primeiroDiaDoMes = () => {
  const today = new Date()
  return localDateString(new Date(today.getFullYear(), today.getMonth(), 1))
}
const hoje = () => localDateString()

function baixar(nome: string, conteudo: BlobPart, tipo: string) {
  const blob = new Blob([conteudo], { type: tipo })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = nome
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

async function carregarLogoPdf() {
  const imagem = new Image()
  imagem.src = `${import.meta.env.BASE_URL}assets/logoapp.jpeg`
  await imagem.decode()
  const canvas = document.createElement('canvas')
  const largura = 96
  canvas.width = largura
  canvas.height = largura
  const contexto = canvas.getContext('2d', { willReadFrequently: true })
  if (!contexto) return undefined
  contexto.drawImage(imagem, 0, 0, largura, largura)
  const { data } = contexto.getImageData(0, 0, largura, largura)
  let pixelsHex = ''
  for (let index = 0; index < data.length; index += 4) {
    pixelsHex += data[index].toString(16).padStart(2, '0')
    pixelsHex += data[index + 1].toString(16).padStart(2, '0')
    pixelsHex += data[index + 2].toString(16).padStart(2, '0')
  }
  return { largura, altura: largura, pixelsHex }
}

export default function Relatorios() {
  const db = useDb()
  const [inicio, setInicio] = useState(primeiroDiaDoMes())
  const [fim, setFim] = useState(hoje())
  const [resumo, setResumo] = useState<ResumoRow | null>(null)
  const [produtos, setProdutos] = useState<ProdutoRow[]>([])
  const [clientes, setClientes] = useState<ClienteRow[]>([])
  const [custos, setCustos] = useState<CustoRow[]>([])
  const [erro, setErro] = useState('')
  const [carregando, setCarregando] = useState(false)
  const [exportando, setExportando] = useState('')
  const [aba, setAba] = useState<'geral' | 'vendas' | 'producao'>('geral')
  const [opcoesExport, setOpcoesExport] = useState(false)
  const [meses, setMeses] = useState<MesRow[]>([])

  const consultar = async () => {
    if (!inicio || !fim || inicio > fim) {
      setErro('Informe um intervalo de datas válido.')
      return
    }
    setErro('')
    setCarregando(true)
    try {
      const from = localDateStartIso(inicio)
      const to = localDateAfterIso(fim)
      const [summaryRows, productRows, customerRows, costRows, monthRows] = await Promise.all([
        db.query<ResumoRow>(
          `SELECT COUNT(*) AS vendas,
                  COALESCE(SUM(v.total_cents - COALESCE((SELECT SUM(tx.valor_cents) FROM lancamento tx
                    WHERE tx.origem_tipo='venda' AND tx.origem_id=v.id AND tx.categoria='Taxa de pagamento' AND tx.tipo='despesa'),0)),0) AS total_cents,
                  COALESCE(SUM(CASE WHEN v.status_pagamento='pago' THEN v.total_cents - COALESCE((SELECT SUM(tx.valor_cents) FROM lancamento tx
                    WHERE tx.origem_tipo='venda' AND tx.origem_id=v.id AND tx.categoria='Taxa de pagamento' AND tx.tipo='despesa'),0) ELSE 0 END),0) AS pagas_cents,
                  COALESCE(SUM(CASE WHEN v.status_pagamento!='pago' THEN v.total_cents - COALESCE((SELECT SUM(tx.valor_cents) FROM lancamento tx
                    WHERE tx.origem_tipo='venda' AND tx.origem_id=v.id AND tx.categoria='Taxa de pagamento' AND tx.tipo='despesa'),0) ELSE 0 END),0) AS pendentes_cents,
                  COALESCE((SELECT SUM(lucro_venda-desconto_cents-taxa_cents) FROM (
                              SELECT v2.id, v2.desconto_cents,
                                     COALESCE((SELECT SUM(tx.valor_cents) FROM lancamento tx
                                       WHERE tx.origem_tipo='venda' AND tx.origem_id=v2.id AND tx.categoria='Taxa de pagamento' AND tx.tipo='despesa'),0) AS taxa_cents,
                                     SUM(vi.quantidade*(vi.preco_unit_cents-vi.custo_unit_cents)) AS lucro_venda
                              FROM venda v2 JOIN venda_item vi ON vi.venda_id=v2.id
                              WHERE v2.deleted_at IS NULL AND vi.deleted_at IS NULL AND v2.data>=? AND v2.data<?
                              GROUP BY v2.id
                            )),0) AS lucro_cents
           FROM venda v WHERE v.deleted_at IS NULL AND v.data>=? AND v.data<?`,
          [from, to, from, to],
        ),
        db.query<ProdutoRow>(
          `SELECT pv.nome AS nome, SUM(vi.quantidade) AS unidades,
                  SUM(vi.quantidade*vi.preco_unit_cents) AS faturamento_cents,
                  SUM(vi.quantidade*(vi.preco_unit_cents-vi.custo_unit_cents)) -
                    SUM(CASE WHEN v.total_cents+v.desconto_cents>0
                      THEN v.desconto_cents*(vi.quantidade*vi.preco_unit_cents*1.0)/(v.total_cents+v.desconto_cents)
                      ELSE 0 END) AS lucro_cents
           FROM venda_item vi JOIN venda v ON v.id=vi.venda_id
           JOIN produto_variante pv ON pv.id=vi.variante_id JOIN produto p ON p.id=pv.produto_id
           WHERE v.deleted_at IS NULL AND vi.deleted_at IS NULL AND v.data>=? AND v.data<?
           GROUP BY p.id, pv.id ORDER BY lucro_cents DESC`,
          [from, to],
        ),
        db.query<ClienteRow>(
          `SELECT COALESCE(c.nome, 'Sem cliente') AS nome, COUNT(DISTINCT v.id) AS vendas,
                  SUM(v.total_cents - COALESCE((SELECT SUM(tx.valor_cents) FROM lancamento tx
                    WHERE tx.origem_tipo='venda' AND tx.origem_id=v.id AND tx.categoria='Taxa de pagamento' AND tx.tipo='despesa'),0)) AS faturamento_cents
           FROM venda v LEFT JOIN cliente c ON c.id=v.cliente_id
           WHERE v.deleted_at IS NULL AND v.data>=? AND v.data<?
           GROUP BY v.cliente_id ORDER BY faturamento_cents DESC LIMIT 20`,
          [from, to],
        ),
        db.query<CustoRow>(
          `SELECT 'Compra' AS tipo, i.nome AS insumo, c.data, ci.quantidade_base AS quantidade,
                  ci.total_cents*1.0/ci.quantidade_base AS custo_unit_cents, ci.total_cents, i.unidade_base AS unidade
           FROM compra_item ci JOIN compra c ON c.id=ci.compra_id JOIN insumo i ON i.id=ci.insumo_id
           WHERE ci.deleted_at IS NULL AND c.deleted_at IS NULL AND c.cancelada_em IS NULL AND c.data>=? AND c.data<?
           UNION ALL
           SELECT 'Cadastro inicial' AS tipo, i.nome AS insumo, m.created_at AS data,
                  m.quantidade AS quantidade, m.custo_unit AS custo_unit_cents,
                  ROUND(m.quantidade*m.custo_unit) AS total_cents, i.unidade_base AS unidade
           FROM movimento_estoque m JOIN insumo i ON i.id=m.item_id
           WHERE m.item_tipo='insumo' AND m.tipo='cadastro' AND m.deleted_at IS NULL AND i.deleted_at IS NULL
             AND m.created_at>=? AND m.created_at<?
           ORDER BY data DESC, insumo`,
          [from, to, from, to],
        ),
        db.query<MesRow>(
          `SELECT strftime('%Y-%m', data) AS mes, COALESCE(SUM(total_cents), 0) AS total_cents
           FROM venda WHERE deleted_at IS NULL
           GROUP BY mes ORDER BY mes DESC LIMIT 5`,
        ),
      ])
      setResumo(summaryRows[0] ?? { vendas: 0, total_cents: 0, pagas_cents: 0, pendentes_cents: 0, lucro_cents: 0 })
      setProdutos(productRows)
      setClientes(customerRows)
      setCustos(costRows)
      setMeses(monthRows.reverse())
    } catch (error) {
      setErro(error instanceof Error ? error.message : String(error))
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => {
    void consultar()
  }, [])

  const tabelas: RelatorioTabela[] = [
    { nome: 'Resumo', colunas: ['Métrica', 'Valor'], linhas: resumo ? [
      ['Vendas', resumo.vendas], ['Faturamento', formatBRL(resumo.total_cents)],
      ['Recebido', formatBRL(resumo.pagas_cents)], ['A receber', formatBRL(resumo.pendentes_cents)],
      ['Lucro estimado', formatBRL(resumo.lucro_cents)],
    ] : [] },
    { nome: 'Lucro por produto', colunas: ['Produto', 'Unidades', 'Faturamento', 'Lucro estimado'],
      linhas: produtos.map((row) => [row.nome, row.unidades, formatBRL(row.faturamento_cents), formatBRL(row.lucro_cents)]) },
    { nome: 'Melhores clientes', colunas: ['Cliente', 'Vendas', 'Faturamento'],
      linhas: clientes.map((row) => [capitalizarNome(row.nome), row.vendas, formatBRL(row.faturamento_cents)]) },
    { nome: 'Compras e cadastros de insumos', colunas: ['Tipo', 'Insumo', 'Data', 'Quantidade', 'Custo unitário', 'Total'],
      linhas: custos.map((row) => [row.tipo, row.insumo, formatBRDate(row.data), `${row.quantidade} ${row.unidade}`, formatBRLUnitario(row.custo_unit_cents), formatBRL(row.total_cents)]) },
  ]

  const exportarCsv = () => {
    setExportando('csv')
    try {
      baixar(`mz-relatorios-${inicio}-${fim}.csv`, gerarCsv(tabelas, {
        titulo: 'MZ Gestão',
        periodo: `${formatBRDate(inicio)} a ${formatBRDate(fim)}`,
      }), 'text/csv;charset=utf-8')
    } catch (error) {
      setErro(error instanceof Error ? error.message : String(error))
    } finally {
      setExportando('')
    }
  }

  const exportarPdf = async () => {
    setExportando('pdf')
    try {
      const logo = await carregarLogoPdf()
      const pdf = criarPdf({
        inicio: formatBRDate(inicio),
        fim: formatBRDate(fim),
        logo,
        resumo: resumo ? [
          { label: 'Vendas', valor: String(resumo.vendas) },
          { label: 'Faturamento', valor: formatBRL(resumo.total_cents) },
          { label: 'Recebido', valor: formatBRL(resumo.pagas_cents) },
          { label: 'A receber', valor: formatBRL(resumo.pendentes_cents) },
          { label: 'Lucro estimado', valor: formatBRL(resumo.lucro_cents) },
        ] : [],
        secoes: [
          {
            titulo: 'Lucro por produto',
            colunas: ['Produto', 'Unidades', 'Faturamento', 'Lucro estimado'],
            linhas: produtos.map((row) => [row.nome, String(row.unidades), formatBRL(row.faturamento_cents), formatBRL(row.lucro_cents)]),
          },
          {
            titulo: 'Melhores clientes',
            colunas: ['Cliente', 'Vendas', 'Faturamento'],
            linhas: clientes.map((row) => [capitalizarNome(row.nome), String(row.vendas), formatBRL(row.faturamento_cents)]),
          },
          {
            titulo: 'Compras e cadastros de insumos',
            colunas: ['Tipo', 'Insumo', 'Data', 'Quantidade', 'Custo unitario', 'Total'],
            linhas: custos.map((row) => [row.tipo, row.insumo, formatBRDate(row.data), `${row.quantidade} ${row.unidade}`, formatBRLUnitario(row.custo_unit_cents), formatBRL(row.total_cents)]),
          },
        ],
      })
      baixar(`mz-relatorios-${inicio}-${fim}.pdf`, new Uint8Array(pdf), 'application/pdf')
    } catch (error) {
      setErro(error instanceof Error ? error.message : String(error))
    } finally {
      setExportando('')
    }
  }

  const maxMes = Math.max(1, ...meses.map((m) => m.total_cents))
  const labelMes = (ym: string) => {
    const [, m] = ym.split('-')
    const nomes = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
    return nomes[Math.max(0, Math.min(11, Number(m) - 1))] ?? ym
  }

  return (
    <div className="mz-page">
      <AppBar title="Relatórios" backTo="/mais" />
      <div className="mz-content">
      <p className="sb">Vendas, lucro estimado, clientes e evolução dos custos.</p>
      {erro && <p className="notice error" role="alert">{erro}</p>}

      <div className="sg" role="tablist" aria-label="Categoria de relatório">
        {([['geral', 'Geral'], ['vendas', 'Vendas'], ['producao', 'Produção']] as const).map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={aba === key} className={aba === key ? 'a' : ''} onClick={() => setAba(key)}>
            {label}
          </button>
        ))}
      </div>

      <section className="cd">
        <div className="g">
          <SeletorData rotulo="De" id="relatorio.inicio" valor={inicio} max={hoje()} onChange={(valor) => {
            setInicio(valor)
            if (fim && fim < valor) setFim(valor)
          }} />
          <SeletorData rotulo="Até" id="relatorio.fim" valor={fim} min={inicio} max={hoje()} onChange={setFim} />
        </div>
        <button className="bt mz-btn-dark" disabled={carregando} onClick={() => void consultar()} data-testid="relatorio.consultar">
          {carregando ? 'Consultando...' : 'Gerar relatório'}
        </button>
        {carregando && <CarregandoLinhas quantidade={3} />}
        {resumo && aba === 'geral' && (
          <>
            <div className="metric-grid" style={{ marginTop: 12 }}>
              <div className="cd metric"><small>Vendas</small><b>{resumo.vendas}</b><span>no período</span></div>
              <div className="cd metric"><small>Faturamento</small><b>{formatBRL(resumo.total_cents)}</b><span>total</span></div>
              <div className="cd metric"><small>Lucro estimado</small><b>{formatBRL(resumo.lucro_cents)}</b><span>nas vendas</span></div>
              <div className="cd metric"><small>A receber</small><b>{formatBRL(resumo.pendentes_cents)}</b><span>pendente</span></div>
            </div>
            {meses.length > 0 && (
              <div className="mz-bar-chart" aria-label="Faturamento por mês">
                <div className="mz-bar-chart-head">
                  <b>Faturamento por Mês</b>
                  <span className="mz-chip dark">{formatBRL(resumo.total_cents)}</span>
                </div>
                <div className="mz-bar-chart-cols">
                  {meses.map((m, idx) => {
                    const pct = Math.max(12, Math.round((m.total_cents / maxMes) * 100))
                    const tone = idx === meses.length - 1 ? 'var(--br)' : idx >= meses.length - 2 ? 'var(--mz-caramel)' : 'var(--go)'
                    return (
                      <div className="mz-bar-col" key={m.mes} title={`${labelMes(m.mes)}: ${formatBRL(m.total_cents)}`}>
                        <div className="mz-bar-fill" style={{ height: `${pct}%`, background: tone }} />
                        <small>{labelMes(m.mes)}</small>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
            <button className="bt mz-btn-dark" disabled={Boolean(exportando)} onClick={() => setOpcoesExport(true)}>
              {exportando ? 'Exportando...' : 'Exportar Relatório'}
            </button>
          </>
        )}
      </section>
      {resumo && (
        <>
          {aba === 'geral' && !produtos.length && !clientes.length && !custos.length && resumo.vendas === 0 &&
            <EstadoVazio titulo="Sem registros no período" descricao="Altere as datas ou registre novas vendas." icon="chart" />}
          {(aba === 'geral' || aba === 'vendas') && (
            <>
              <section className="cd report-results-section"><h2>Lucro por produto</h2>
                {produtos.map((row) => <div className="r report-row" key={row.nome}>
                  <span className="report-row-main" title={row.nome}><span className="report-row-name">{row.nome}</span><small>{row.unidades} unidades · vendas {formatBRL(row.faturamento_cents)}</small></span>
                  <b className="report-row-value">{formatBRL(row.lucro_cents)}</b>
                </div>)}
                {!produtos.length && <EstadoVazio titulo="Sem vendas" descricao="Não há produtos vendidos neste período." icon="sell" />}
              </section>
              <section className="cd"><h2>Melhores clientes</h2>
                {clientes.map((row) => <div className="r report-row" key={row.nome}>
                  <span className="report-row-main" title={capitalizarNome(row.nome)}><span className="report-row-name">{capitalizarNome(row.nome)}</span><small>{row.vendas} vendas</small></span>
                  <b className="report-row-value">{formatBRL(row.faturamento_cents)}</b>
                </div>)}
                {!clientes.length && <EstadoVazio titulo="Sem clientes no período" descricao="Não há vendas vinculadas a clientes." icon="users" />}
              </section>
            </>
          )}
          {(aba === 'geral' || aba === 'producao') && (
            <section className="cd"><h2>Compras e cadastros de insumos</h2>
              {custos.map((row, index) => <div className="r report-row" key={`${row.insumo}-${row.data}-${index}`}>
                <span className="report-row-main" title={row.insumo}><span className="report-row-name">{row.insumo}</span><small>{row.tipo} · {formatBRDate(row.data)} · {row.quantidade} {row.unidade} · {formatBRLUnitario(row.custo_unit_cents)} por {row.unidade}</small></span>
                <b className="report-row-value">{formatBRL(row.total_cents)}</b>
              </div>)}
              {!custos.length && <EstadoVazio titulo="Sem custos no período" descricao="Não há compras ou cadastros de insumos neste intervalo." icon="stock" />}
            </section>
          )}
        </>
      )}
      </div>
      <ModalOpcoes
        aberto={opcoesExport}
        titulo="Exportar Relatório"
        onFechar={() => setOpcoesExport(false)}
        opcoes={[
          { label: 'Exportar para PDF', icon: 'download', onClick: () => { void exportarPdf() } },
          { label: 'Exportar para CSV', icon: 'share', onClick: exportarCsv },
        ]}
      />
    </div>
  )
}
