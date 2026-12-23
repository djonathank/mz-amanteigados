import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useDb } from '../data/DbContext'
import { useGoogleSync } from '../data/GoogleSyncContext'
import { formatBRL } from '../domain/money'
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
}

export default function Inicio() {
  const db = useDb()
  const google = useGoogleSync()
  const [resumo, setResumo] = useState<Resumo | null>(null)
  const [erro, setErro] = useState('')
  const [periodo, setPeriodo] = useState<'hoje' | 'semana' | 'mes'>('hoje')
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
  const saudacao = agora.getHours() < 12 ? 'Bom dia!' : agora.getHours() < 18 ? 'Boa tarde!' : 'Boa noite!'

  useEffect(() => {
    let ativo = true
    const carregar = async () => {
      try {
        const [
          vendas, vendasMesAnterior, lucro, vendasHoje, vendasSemana, vendasMes,
          faturamentoHoje, faturamentoSemana, receitas, produtos, insumos,
          estoqueBaixo, pedidosAbertos, pedidosProximos, contasVencidas, usuario,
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
        })
        setErro('')
      } catch (e) {
        if (ativo) setErro(e instanceof Error ? e.message : String(e))
      }
    }
    void carregar()
    return () => { ativo = false }
  }, [db, inicioHoje, fimHoje, inicioSemana, inicioMes, fimMes, inicioMesAnterior, fimMesAnterior, hojeLocal, limiteSemanaLocal])

  return (
    <>
      <header className="home-header">
        <Link className="home-avatar-link" to="/menu" aria-label="Abrir menu do usuÃ¡rio" data-testid="inicio.menu-usuario">
          <img className="home-avatar" src={carregarAvatar()} alt="" />
        </Link>
        <div className="home-header-copy">
          <small>{agora.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</small>
          <h1>{saudacao}</h1>
          <p className="sb">{resumo?.nomeUsuario ? `Olá, ${resumo.nomeUsuario}` : 'Sua gestão, em um só lugar'}</p>
        </div>
        <div className="home-header-actions">
          <span className={`sync-badge ${google.sincronizando ? 'syncing' : google.erro ? 'error' : 'ok'}`} title={google.erro || (google.sincronizadoEm ? `Sincronizado em ${new Date(google.sincronizadoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : 'Sincronização Google')}>
            <span aria-hidden="true" />
            {google.sincronizando ? 'Sincronizando' : google.erro ? 'Offline' : 'Sincronizado'}
          </span>
          <button type="button" className="home-personalize" aria-expanded={painelPersonalizar} onClick={() => setPainelPersonalizar((value) => !value)}>
            <Icon name="settings" size={16} />
          </button>
        </div>
      </header>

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
          <div className="home-overview-grid">
            <section className="hero" aria-label="Faturamento no mês">
              <div className="hero-heading">
                <small>Faturamento no mês</small>
                {resumo.faturamentoMesAnterior > 0 && (() => {
                  const variacao = ((resumo.faturamentoMes - resumo.faturamentoMesAnterior) / resumo.faturamentoMesAnterior) * 100
                  return (
                    <span className={`hero-trend ${variacao >= 0 ? 'positive' : 'negative'}`}>
                      {variacao >= 0 ? '↑' : '↓'} {Math.abs(variacao).toFixed(0)}%
                    </span>
                  )
                })()}
              </div>
              <b>{formatBRL(resumo.faturamentoMes)}</b>
              <div className="hero-profit">
                <span>Lucro estimado</span>
                <strong>
                  {formatBRL(resumo.lucroMes)}
                  {resumo.faturamentoMes > 0 && (
                    <small> · {Math.round((resumo.lucroMes / resumo.faturamentoMes) * 100)}% de margem</small>
                  )}
                </strong>
              </div>
            </section>

            <section className="quick-actions" aria-label="Ações rápidas">
              <Link className="primary" to="/vender"><span className="quick-icon"><Icon name="sell" /></span><span><small>Ação principal</small>Vender</span></Link>
              <Link to="/receitas"><span className="quick-icon"><Icon name="recipe" /></span>Receitas</Link>
              <Link to="/compra"><span className="quick-icon"><Icon name="cart" /></span>Comprar</Link>
            </section>
          </div>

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
                  <button type="button" className={periodo === value ? 'active' : ''} onClick={() => setPeriodo(value)} key={value}>{label}</button>
                ))}
              </div>
            </div>
            <div className="metric-grid">
              <div className="cd metric">
                <small>Faturamento</small>
                <b>{formatBRL(periodo === 'hoje' ? resumo.faturamentoHoje : periodo === 'semana' ? resumo.faturamentoSemana : resumo.faturamentoMes)}</b>
                <span>{periodo === 'hoje' ? 'hoje' : periodo === 'semana' ? 'nos últimos 7 dias' : 'neste mês'}</span>
              </div>
              <div className="cd metric">
                <small>Vendas</small>
                <b>{periodo === 'hoje' ? resumo.vendasHoje : periodo === 'semana' ? resumo.vendasSemana : resumo.vendasMes}</b>
                <span>registradas</span>
              </div>
              <div className="cd metric"><small>Insumos</small><b>{resumo.insumos}</b><span>cadastrados</span></div>
            </div>
          </section>
          )}

          {blocosVisiveis.alertas && (
          <section className="home-attention" aria-label="Itens que precisam de atenção">
            <h2>Precisa de atenção</h2>
            <div className="home-attention-grid">
              <Link className="cd home-attention-card" to="/estoque"><span>Estoque baixo</span><b>{resumo.estoqueBaixo}</b><small>{resumo.estoqueBaixo ? 'Ver insumos para repor' : 'Tudo dentro do mínimo'}</small></Link>
              <Link className="cd home-attention-card" to="/encomendas"><span>Pedidos agendados</span><b>{resumo.pedidosAbertos}</b><small>{resumo.pedidosAbertos ? 'Acompanhar entregas' : 'Nenhum pedido pendente'}</small></Link>
              <Link className="cd home-attention-card" to="/encomendas"><span>Próximos 7 dias</span><b>{resumo.pedidosProximos}</b><small>{resumo.pedidosProximos ? 'Entregas a preparar' : 'Nenhuma entrega próxima'}</small></Link>
              <Link className="cd home-attention-card" to="/financeiro"><span>Contas vencidas</span><b>{resumo.contasVencidas}</b><small>{resumo.contasVencidas ? 'Lançamentos pendentes' : 'Tudo em dia'}</small></Link>
            </div>
          </section>
          )}

        </>
      )}
    </>
  )
}
