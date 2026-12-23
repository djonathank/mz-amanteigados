import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useDb } from '../data/DbContext'
import { formatBRL } from '../domain/money'
import { Icon } from './ui'
import { carregarAvatar } from './avatar'
import { maisOpcoes } from './Mais'

interface Resumo {
  faturamentoMes: number
  lucroMes: number
  vendasHoje: number
  receitas: number
  produtos: number
  insumos: number
  estoqueBaixo: number
  pedidosAbertos: number
  nomeUsuario: string
}

export default function Inicio() {
  const db = useDb()
  const [resumo, setResumo] = useState<Resumo | null>(null)
  const [erro, setErro] = useState('')
  const agora = new Date()
  const inicioHoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate()).toISOString()
  const fimHoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1).toISOString()
  const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1).toISOString()
  const fimMes = new Date(agora.getFullYear(), agora.getMonth() + 1, 1).toISOString()
  const saudacao = agora.getHours() < 12 ? 'Bom dia!' : agora.getHours() < 18 ? 'Boa tarde!' : 'Boa noite!'

  useEffect(() => {
    let ativo = true
    const carregar = async () => {
      try {
        const [vendas, lucro, vendasHoje, receitas, produtos, insumos, estoqueBaixo, pedidosAbertos, usuario] = await Promise.all([
          db.query<{ total: number }>(
            `SELECT COALESCE(SUM(v.total_cents - COALESCE((SELECT SUM(tx.valor_cents) FROM lancamento tx
               WHERE tx.origem_tipo='venda' AND tx.origem_id=v.id AND tx.categoria='Taxa de pagamento' AND tx.tipo='despesa'),0)), 0) AS total
             FROM venda v WHERE v.deleted_at IS NULL AND v.data >= ? AND v.data < ?`,
            [inicioMes, fimMes],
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
          db.query<{ total: number }>('SELECT COUNT(*) AS total FROM receita WHERE deleted_at IS NULL'),
          db.query<{ total: number }>('SELECT COUNT(*) AS total FROM produto WHERE deleted_at IS NULL'),
          db.query<{ total: number }>('SELECT COUNT(*) AS total FROM insumo WHERE deleted_at IS NULL'),
          db.query<{ total: number }>('SELECT COUNT(*) AS total FROM insumo WHERE deleted_at IS NULL AND ativo=1 AND estoque_minimo>0 AND estoque_atual<=estoque_minimo'),
          db.query<{ total: number }>("SELECT COUNT(*) AS total FROM encomenda WHERE deleted_at IS NULL AND status='agendado'"),
          db.query<{ valor: string }>('SELECT valor FROM config WHERE chave=?', ['nome_usuario']),
        ])
        if (!ativo) return
        setResumo({
          faturamentoMes: vendas[0]?.total ?? 0,
          lucroMes: lucro[0]?.total ?? 0,
          vendasHoje: vendasHoje[0]?.total ?? 0,
          receitas: receitas[0]?.total ?? 0,
          produtos: produtos[0]?.total ?? 0,
          insumos: insumos[0]?.total ?? 0,
          estoqueBaixo: estoqueBaixo[0]?.total ?? 0,
          pedidosAbertos: pedidosAbertos[0]?.total ?? 0,
          nomeUsuario: usuario[0]?.valor ?? '',
        })
        setErro('')
      } catch (e) {
        if (ativo) setErro(e instanceof Error ? e.message : String(e))
      }
    }
    void carregar()
    return () => { ativo = false }
  }, [db, inicioHoje, fimHoje, inicioMes, fimMes])

  return (
    <>
      <header className="home-header">
        <Link className="home-avatar-link" to="/menu" aria-label="Abrir menu do usuÃ¡rio" data-testid="inicio.menu-usuario">
          <img className="home-avatar" src={carregarAvatar()} alt="" />
        </Link>
        <div><small>{agora.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</small><h1>{saudacao}</h1>
         <p className="sb">{resumo?.nomeUsuario ? `OlÃ¡, ${resumo.nomeUsuario}` : 'Sua gestÃ£o, em um sÃ³ lugar'}</p>
        </div>
       
      </header>
      
      {erro && <p className="notice error" role="alert">NÃ£o foi possÃ­vel carregar o resumo: {erro}</p>}
      {!resumo ? <p className="notice" role="status">Carregando o resumo...</p> : (
        <>
          <section className="hero" aria-label="Faturamento no mÃªs">
            <small>Faturamento no mÃªs</small>
            <b>{formatBRL(resumo.faturamentoMes)}</b>
            <small>Lucro estimado nas vendas: {formatBRL(resumo.lucroMes)}</small>
          </section>

          <section className="quick-actions" aria-label="AÃ§Ãµes rÃ¡pidas">
            <Link to="/vender"><span className="quick-icon"><Icon name="sell" /></span>Vender</Link>
            <Link to="/receitas"><span className="quick-icon"><Icon name="recipe" /></span>Receitas</Link>
            <Link to="/compra"><span className="quick-icon"><Icon name="cart" /></span>Comprar</Link>
          </section>

          <section className="metric-grid" aria-label="Resumo operacional">
            <div className="cd metric"><small>Vendas hoje</small><b>{resumo.vendasHoje}</b><span>registradas</span></div>
            <div className="cd metric"><small>Produtos à venda</small><b>{resumo.produtos}</b><span>{resumo.receitas} receitas cadastradas</span></div>
          </section>

          <section className="home-attention" aria-label="Itens que precisam de atenção">
            <h2>Precisa de atenção</h2>
            <div className="home-attention-grid">
              <Link className="cd home-attention-card" to="/estoque"><span>Estoque baixo</span><b>{resumo.estoqueBaixo}</b><small>{resumo.estoqueBaixo ? 'Ver insumos para repor' : 'Tudo dentro do mínimo'}</small></Link>
              <Link className="cd home-attention-card" to="/encomendas"><span>Pedidos agendados</span><b>{resumo.pedidosAbertos}</b><small>{resumo.pedidosAbertos ? 'Acompanhar entregas' : 'Nenhum pedido pendente'}</small></Link>
            </div>
          </section>
          <section className="cd home-links">
            <h2>Acesso rápido</h2>
            <div className="home-options-carousel" aria-label="Opções do menu Mais">
              {maisOpcoes.map((opcao) => (
                <Link className="home-option-card" to={opcao.to} key={opcao.to}>
                  <span className="ic"><Icon name={opcao.icon} /></span>
                  <span>{opcao.titulo}</span>
                </Link>
              ))}
            </div>
          </section>

          
        </>
      )}
    </>
  )
}
