import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useDb } from '../data/DbContext'
import { useGoogleSync } from '../data/GoogleSyncContext'
import { formatBRL } from '../domain/money'
import { AppBar } from './BrandArt'
import { Icon } from './ui'
import { carregarAvatar } from './avatar'

interface Resumo {
  faturamentoMes: number
  faturamentoMesAnterior: number
  lucroMes: number
  vendasHoje: number
  vendasSemana: number
  vendasMes: number
  faturamentoHoje: number
  faturamentoSemana: number
  receitas: number
  produtos: number
  insumos: number
  estoqueBaixo: number
  pedidosAbertos: number
  pedidosProximos: number
  contasVencidas: number
  nomeUsuario: string
  produtoDestaque: string
}

export default function Inicio() {
  const db = useDb()
  const google = useGoogleSync()
  const [resumo, setResumo] = useState<Resumo | null>(null)
  const [erro, setErro] = useState('')
  const [periodo, setPeriodo] = useState<'hoje' | 'semana' | 'mes'>('mes')
  const [painelPersonalizar, setPainelPersonalizar] = useState(false)
  const [blocosVisiveis, setBlocosVisiveis] = useState(() => {
    try {
      const saved = localStorage.getItem('mz-home-blocos')
      if (saved) return JSON.parse(saved) as { hoje: boolean; alertas: boolean }
    } catch { /* Usa o padrão se o navegador bloquear o armazenamento local. */ }
    return { hoje: true, alertas: true }
  })

  const agora = new Date()
  const inicioHoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate()).toISOString()
  const fimHoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1).toISOString()
  const inicioSemana = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - 6).toISOString()
  const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1).toISOString()
  const fimMes = new Date(agora.getFullYear(), agora.getMonth() + 1, 1).toISOString()
  const inicioMesAnterior = new Date(agora.getFullYear(), agora.getMonth() - 1, 1).toISOString()
  const fimMesAnterior = new Date(agora.getFullYear(), agora.getMonth(), 1).toISOString()
  const hojeLocal = new Date().toLocaleDateString('sv-SE')
  const limiteSemanaLocal = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 7).toLocaleDateString('sv-SE')

  useEffect(() => {
    let ativo = true
    const carregar = async () => {
      try {
        const [
          vendas, vendasMesAnterior, lucro, vendasHoje, vendasSemana, vendasMes,
          faturamentoHoje, faturamentoSemana, receitas, produtos, insumos,
          estoqueBaixo, pedidosAbertos, pedidosProximos, contasVencidas, usuario, destaque,
        ] = await Promise.all([
          db.query<{ total: number }>(
            `SELECT COALESCE(SUM(v.total_cents - COALESCE((SELECT SUM(tx.valor_cents) FROM lancamento tx
               WHERE tx.origem_tipo='venda' AND tx.origem_id=v.id AND tx.categoria='Taxa de pagamento' AND tx.tipo='despesa'),0)), 0) AS total
             FROM venda v WHERE v.deleted_at IS NULL AND v.data >= ? AND v.data < ?`,
            [inicioMes, fimMes],
          ),
          db.query<{ total: number }>(
            `SELECT COALESCE(SUM(v.total_cents - COALESCE((SELECT SUM(tx.valor_cents) FROM lancamento tx
               WHERE tx.origem_tipo='venda' AND tx.origem_id=v.id AND tx.categoria='Taxa de pagamento' AND tx.tipo='despesa'),0)), 0) AS total
             FROM venda v WHERE v.deleted_at IS NULL AND v.data >= ? AND v.data < ?`,
            [inicioMesAnterior, fimMesAnterior],
          ),
          db.query<{ total: number }>(
            `SELECT COALESCE(SUM(vi.quantidade * (vi.preco_unit_cents - vi.custo_unit_cents)), 0) AS total
             FROM venda_item vi JOIN venda v ON v.id = vi.venda_id
             WHERE v.deleted_at IS NULL AND v.data >= ? AND v.data < ?`,
            [inicioMes, fimMes],
          ),
          db.query<{ total: number }>(
            'SELECT COUNT(*) AS total FROM venda WHERE deleted_at IS NULL AND data >= ? AND data < ?',
            [inicioHoje, fimHoje],
          ),
          db.query<{ total: number }>(
            'SELECT COUNT(*) AS total FROM venda WHERE deleted_at IS NULL AND data >= ? AND data < ?',
            [inicioSemana, fimHoje],
          ),
          db.query<{ total: number }>(
            'SELECT COUNT(*) AS total FROM venda WHERE deleted_at IS NULL AND data >= ? AND data < ?',
            [inicioMes, fimMes],
          ),
          db.query<{ total: number }>(
            `SELECT COALESCE(SUM(v.total_cents - COALESCE((SELECT SUM(tx.valor_cents) FROM lancamento tx
               WHERE tx.origem_tipo='venda' AND tx.origem_id=v.id AND tx.categoria='Taxa de pagamento' AND tx.tipo='despesa'),0)), 0) AS total
             FROM venda v WHERE v.deleted_at IS NULL AND v.data >= ? AND v.data < ?`,
            [inicioHoje, fimHoje],
          ),
          db.query<{ total: number }>(
            `SELECT COALESCE(SUM(v.total_cents - COALESCE((SELECT SUM(tx.valor_cents) FROM lancamento tx
               WHERE tx.origem_tipo='venda' AND tx.origem_id=v.id AND tx.categoria='Taxa de pagamento' AND tx.tipo='despesa'),0)), 0) AS total
             FROM venda v WHERE v.deleted_at IS NULL AND v.data >= ? AND v.data < ?`,
            [inicioSemana, fimHoje],
          ),
          db.query<{ total: number }>('SELECT COUNT(*) AS total FROM receita WHERE deleted_at IS NULL'),
          db.query<{ total: number }>('SELECT COUNT(*) AS total FROM produto WHERE deleted_at IS NULL'),
          db.query<{ total: number }>('SELECT COUNT(*) AS total FROM insumo WHERE deleted_at IS NULL'),
          db.query<{ total: number }>('SELECT COUNT(*) AS total FROM insumo WHERE deleted_at IS NULL AND ativo=1 AND estoque_minimo>0 AND estoque_atual<=estoque_minimo'),
          db.query<{ total: number }>("SELECT COUNT(*) AS total FROM encomenda WHERE deleted_at IS NULL AND status IN ('pedido','agendado')"),
          db.query<{ total: number }>(
            "SELECT COUNT(*) AS total FROM encomenda WHERE deleted_at IS NULL AND status IN ('pedido','agendado') AND data_entrega>=? AND data_entrega<?",
            [hojeLocal, limiteSemanaLocal],
          ),
          db.query<{ total: number }>(
            "SELECT COUNT(*) AS total FROM lancamento WHERE deleted_at IS NULL AND tipo='despesa' AND pago=0 AND vencimento IS NOT NULL AND vencimento<?",
            [hojeLocal],
          ),
          db.query<{ valor: string }>('SELECT valor FROM config WHERE chave=?', ['nome_usuario']),
          db.query<{ nome: string }>(
            `SELECT pv.nome AS nome
             FROM venda_item vi JOIN venda v ON v.id = vi.venda_id
             JOIN produto_variante pv ON pv.id = vi.variante_id
             WHERE v.deleted_at IS NULL AND vi.deleted_at IS NULL AND v.data >= ? AND v.data < ?
             GROUP BY pv.id ORDER BY SUM(vi.quantidade) DESC LIMIT 1`,
            [inicioMes, fimMes],
          ),
        ])
        if (!ativo) return
        setResumo({
          faturamentoMes: vendas[0]?.total ?? 0,
          faturamentoMesAnterior: vendasMesAnterior[0]?.total ?? 0,
          lucroMes: lucro[0]?.total ?? 0,
          vendasHoje: vendasHoje[0]?.total ?? 0,
          vendasSemana: vendasSemana[0]?.total ?? 0,
          vendasMes: vendasMes[0]?.total ?? 0,
          faturamentoHoje: faturamentoHoje[0]?.total ?? 0,
          faturamentoSemana: faturamentoSemana[0]?.total ?? 0,
          receitas: receitas[0]?.total ?? 0,
          produtos: produtos[0]?.total ?? 0,
          insumos: insumos[0]?.total ?? 0,
          estoqueBaixo: estoqueBaixo[0]?.total ?? 0,
          pedidosAbertos: pedidosAbertos[0]?.total ?? 0,
          pedidosProximos: pedidosProximos[0]?.total ?? 0,
          contasVencidas: contasVencidas[0]?.total ?? 0,
          nomeUsuario: usuario[0]?.valor ?? '',
          produtoDestaque: destaque[0]?.nome ?? '',
        })
        setErro('')
      } catch (e) {
        if (ativo) setErro(e instanceof Error ? e.message : String(e))
      }
    }
    void carregar()
    return () => { ativo = false }
  }, [db, inicioHoje, fimHoje, inicioSemana, inicioMes, fimMes, inicioMesAnterior, fimMesAnterior, hojeLocal, limiteSemanaLocal])

  const variacao = resumo && resumo.faturamentoMesAnterior > 0
    ? ((resumo.faturamentoMes - resumo.faturamentoMesAnterior) / resumo.faturamentoMesAnterior) * 100
    : null
  const vendasExibidas = resumo
    ? (periodo === 'hoje' ? resumo.vendasHoje : periodo === 'semana' ? resumo.vendasSemana : resumo.vendasMes)
    : 0
  const fatExibido = resumo
    ? (periodo === 'hoje' ? resumo.faturamentoHoje : periodo === 'semana' ? resumo.faturamentoSemana : resumo.faturamentoMes)
    : 0

  return (
    <div className="mz-page">
      <AppBar
        title="MZ Gestão"
        menuTo="/mais"
        right={(
          <>
            <span
              className={`sync-badge ${google.sincronizando ? 'syncing' : google.erro ? 'error' : 'ok'}`}
              title={google.erro || (google.sincronizadoEm ? `Sincronizado em ${new Date(google.sincronizadoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : 'Sincronização Google')}
            >
              <span aria-hidden="true" />
              {google.sincronizando ? 'Sincronizando' : google.erro ? 'Offline' : 'Online'}
            </span>
            <button
              type="button"
              className="mz-appbar-btn"
              aria-label="Personalizar início"
              aria-expanded={painelPersonalizar}
              onClick={() => setPainelPersonalizar((value) => !value)}
            >
              <Icon name="settings" size={18} />
            </button>
          </>
        )}
      />

      <div className="mz-content">
        <Link className="mz-greeting-card" to="/menu" aria-label="Abrir menu do usuário" data-testid="inicio.menu-usuario">
          <img className="home-avatar" src={carregarAvatar()} alt="" />
          <div className="mz-greeting-copy">
            <b>Olá, {resumo?.nomeUsuario || 'Maquiele'}!</b>
            <span>Que tal um resumo do seu negócio hoje?</span>
          </div>
          <small className="mz-greeting-date">
            {agora.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })}
          </small>
        </Link>

        {painelPersonalizar && (
          <section className="home-personalize-panel" aria-label="Personalizar tela inicial">
            {([
              ['hoje', 'Resumo do período'],
              ['alertas', 'Itens que precisam de atenção'],
            ] as const).map(([key, label]) => (
              <label key={key}>
                <input
                  type="checkbox"
                  checked={blocosVisiveis[key]}
                  onChange={(event) => {
                    const next = { ...blocosVisiveis, [key]: event.target.checked }
                    setBlocosVisiveis(next)
                    localStorage.setItem('mz-home-blocos', JSON.stringify(next))
                  }}
                />
                {label}
              </label>
            ))}
          </section>
        )}

        {erro && <p className="notice error" role="alert">Não foi possível carregar o resumo: {erro}</p>}

        {!resumo ? (
          <div className="home-skeleton" role="status" aria-label="Carregando o resumo">
            <div className="home-skeleton-hero" />
            <div className="home-skeleton-actions"><span /><span /><span /></div>
            <div className="home-skeleton-metrics"><span /><span /><span /></div>
          </div>
        ) : (
          <>
            <section className="hero mz-hero-dashboard" aria-label="Faturamento do Mês">
              <div className="mz-hero-row">
                <div>
                  <small>Faturamento do Mês</small>
                  <b>{formatBRL(resumo.faturamentoMes)}</b>
                  {variacao !== null ? (
                    <span className={`hero-trend ${variacao >= 0 ? 'positive' : 'negative'}`}>
                      {variacao >= 0 ? '↑' : '↓'} {Math.abs(variacao).toFixed(1).replace('.', ',')}%
                    </span>
                  ) : (
                    <span className="hero-trend positive">Mês atual</span>
                  )}
                </div>
                <div className="mz-hero-bars" aria-hidden="true">
                  <span style={{ height: '38%', opacity: 0.55 }} />
                  <span style={{ height: '58%', opacity: 0.72 }} />
                  <span style={{ height: '74%', opacity: 0.88 }} />
                  <span style={{ height: '100%' }} />
                </div>
              </div>
              <div className="hero-profit">
                <span>Lucro estimado</span>
                <strong>
                  {formatBRL(resumo.lucroMes)}
                  {resumo.faturamentoMes > 0 && (
                    <small> · {Math.round((resumo.lucroMes / resumo.faturamentoMes) * 100)}% margem</small>
                  )}
                </strong>
              </div>
            </section>

            {blocosVisiveis.hoje && (
              <section className="home-section" aria-label="Resumo do período">
                <div className="home-section-heading">
                  <h2>Visão geral</h2>
                  <div className="home-period-filter" aria-label="Período do resumo">
                    {([
                      ['hoje', 'Hoje'],
                      ['semana', '7 dias'],
                      ['mes', 'Mês'],
                    ] as const).map(([value, label]) => (
                      <button type="button" className={periodo === value ? 'active' : ''} onClick={() => setPeriodo(value)} key={value}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mz-kpi-grid">
                  <Link className="mz-kpi-card" to="/vender">
                    <small>Vendas</small>
                    <b>{vendasExibidas}</b>
                    <span className="mz-kpi-meta positive">{formatBRL(fatExibido)}</span>
                  </Link>
                  <Link className="mz-kpi-card" to="/produtos">
                    <small>Produtos</small>
                    <b>{resumo.produtos}</b>
                    <span className="mz-kpi-meta neutral">{resumo.receitas} receita(s)</span>
                  </Link>
                  <Link className="mz-kpi-card" to="/encomendas">
                    <small>Pedidos</small>
                    <b>{resumo.pedidosAbertos}</b>
                    <span className="mz-kpi-meta info">{resumo.pedidosProximos} nos próx. 7d</span>
                  </Link>
                  <Link className="mz-kpi-card" to="/financeiro">
                    <small>Lucro Estimado</small>
                    <b className="compact">{formatBRL(resumo.lucroMes)}</b>
                    <span className="mz-kpi-meta positive">
                      {resumo.faturamentoMes > 0 ? `${Math.round((resumo.lucroMes / resumo.faturamentoMes) * 100)}% margem` : 'Este mês'}
                    </span>
                  </Link>
                </div>
              </section>
            )}

            {/* <Link className="mz-ia-banner" to="/ia">
              <span className="mz-ia-banner-icon" aria-hidden="true">💡</span>
              <div className="mz-ia-banner-copy">
                <b>Insights da IA ✨</b>
                <p>
                  {resumo.produtoDestaque
                    ? `Seu produto mais vendido foi ${resumo.produtoDestaque}.`
                    : resumo.estoqueBaixo > 0
                      ? `Você tem ${resumo.estoqueBaixo} insumo(s) com estoque baixo.`
                      : 'Pergunte à MZ IA sobre vendas, estoque e precificação.'}
                </p>
                <span>Ver detalhes →</span>
              </div>
            </Link> */}

            {blocosVisiveis.alertas && (
              <section className="home-attention" aria-label="Itens que precisam de atenção">
                <h2>Precisa de atenção</h2>
                <div className="home-attention-grid">
                  <Link className={`cd home-attention-card${resumo.estoqueBaixo > 0 ? ' is-warning' : ''}`} to="/estoque">
                    <span>Estoque baixo</span>
                    <b>{resumo.estoqueBaixo}</b>
                    <small>{resumo.estoqueBaixo ? 'Ver insumos para repor' : 'Tudo dentro do mínimo'}</small>
                  </Link>
                  <Link className="cd home-attention-card" to="/encomendas">
                    <span>Pedidos agendados</span>
                    <b>{resumo.pedidosAbertos}</b>
                    <small>{resumo.pedidosAbertos ? 'Acompanhar entregas' : 'Nenhum pedido pendente'}</small>
                  </Link>
                  <Link className="cd home-attention-card" to="/encomendas">
                    <span>Próximos 7 dias</span>
                    <b>{resumo.pedidosProximos}</b>
                    <small>{resumo.pedidosProximos ? 'Entregas a preparar' : 'Nenhuma entrega próxima'}</small>
                  </Link>
                  <Link className={`cd home-attention-card${resumo.contasVencidas > 0 ? ' is-danger' : ''}`} to="/financeiro">
                    <span>Contas vencidas</span>
                    <b>{resumo.contasVencidas}</b>
                    <small>{resumo.contasVencidas ? 'Lançamentos pendentes' : 'Tudo em dia'}</small>
                  </Link>
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  )
}
