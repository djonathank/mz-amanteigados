import { Link } from 'react-router-dom'
import { AppBar } from './BrandArt'
import { Icon } from './ui'

export const maisOpcoes = [
  { to: '/custos', icon: 'cost', titulo: 'Custos', descricao: 'Taxas e margem', teste: 'mais.custos' },
  { to: '/clientes', icon: 'users', titulo: 'Clientes', descricao: 'Contatos e pedidos', teste: 'mais.clientes' },
  { to: '/fornecedores', icon: 'truck', titulo: 'Fornecedores', descricao: 'Insumos e compras', teste: 'mais.fornecedores' },
  { to: '/estoque', icon: 'stock', titulo: 'Estoque', descricao: 'Saldos e lotes', teste: 'mais.estoque' },
  { to: '/producao', icon: 'factory', titulo: 'Produção', descricao: 'Lotes e perdas', teste: 'mais.producao' },
  { to: '/receitas', icon: 'recipe', titulo: 'Receitas', descricao: 'Fichas técnicas', teste: 'mais.receitas' },
  { to: '/compra', icon: 'cart', titulo: 'Compras', descricao: 'Reposição', teste: 'mais.compra' },
  { to: '/produtos', icon: 'box', titulo: 'Produtos à venda', descricao: 'Embalagens e preços', teste: 'mais.produtos' },
  { to: '/kit-sacola', icon: 'gift', titulo: 'Kit Sacola', descricao: 'Brinde padrão da venda', teste: 'mais.kit-sacola' },
  { to: '/vender', icon: 'bag', titulo: 'Vendas', descricao: 'PDV rápido', teste: 'mais.vendas' },
  { to: '/encomendas', icon: 'calendar', titulo: 'Gestão de pedidos', descricao: 'Agendados', teste: 'mais.encomendas' },
  { to: '/precificacao', icon: 'price', titulo: 'Precificação', descricao: 'Simular margem', teste: 'mais.precificacao' },
  { to: '/financeiro', icon: 'calculator', titulo: 'Financeiro', descricao: 'Caixa e contas', teste: 'mais.financeiro' },
  { to: '/categorias', icon: 'tag', titulo: 'Categorias', descricao: 'Cores e grupos', teste: 'mais.categorias' },
  { to: '/relatorios', icon: 'chart', titulo: 'Relatórios', descricao: 'PDF e métricas', teste: 'mais.relatorios' },
  // { to: '/ia', icon: 'bot', titulo: 'MZ IA', descricao: 'Assistente inteligente', teste: 'mais.ia' },
] as const

export default function Mais() {
  return (
    <div className="mz-page more-page">
      <AppBar title="Mais" backTo="/" />
      <div className="mz-content">
        <p className="mz-section-label">Tudo do seu negócio</p>
        <div className="menu-grid">
          {maisOpcoes.map((opcao) => (
            <Link className="menu-tile" to={opcao.to} data-testid={opcao.teste} key={opcao.to}>
              <div className="menu-tile-head">
                <span className="ic"><Icon name={opcao.icon} size={17} /></span>
                <b>{opcao.titulo}</b>
              </div>
              <small>{opcao.descricao}</small>
            </Link>
          ))}
        </div>
        <Link className="mz-settings-link" to="/menu" data-testid="mais.configuracoes">
          <Icon name="settings" size={17} />
          <span>Configurações, Google Drive &amp; Backup</span>
        </Link>
      </div>
    </div>
  )
}
