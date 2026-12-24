import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useDb } from '../data/DbContext'
import { formatBRL } from '../domain/money'
import { AppBar, ChefBot } from './BrandArt'
import { Icon } from './ui'

interface Insights {
  nomeUsuario: string
  topProduto: { nome: string; unidades: number; faturamento: number } | null
  baixoEstoque: { nome: string; atual: number; minimo: number; unidade: string }[]
  faturamentoMes: number
  lucroMes: number
  despesasMes: number
  vendasMes: number
  margemPadrao: number
  melhorMargem: { nome: string; preco: number; custo: number } | null
}

const SUGESTOES = [
  'Qual produto mais vende?',
  'Vai faltar algum ingrediente?',
  'Sugira um preço ideal',
  'Mostre meu lucro do mês',
] as const

export default function MzIa() {
  const db = useDb()
  const navigate = useNavigate()
  const [insights, setInsights] = useState<Insights | null>(null)
  const [pergunta, setPergunta] = useState('')
  const [resposta, setResposta] = useState('Como posso ajudar hoje?')

  useEffect(() => {
    let ativo = true
    const agora = new Date()
    const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1).toISOString()
    const fimMes = new Date(agora.getFullYear(), agora.getMonth() + 1, 1).toISOString()

    const carregar = async () => {
      const [usuario, margem, topRows, lowRows, finRows, despRows, varRows] = await Promise.all([
        db.query<{ valor: string }>('SELECT valor FROM config WHERE chave=?', ['nome_usuario']),
        db.query<{ valor: string }>('SELECT valor FROM config WHERE chave=?', ['margem_padrao']),
        db.query<{ nome: string; unidades: number; faturamento: number }>(
          `SELECT pv.nome AS nome, SUM(vi.quantidade) AS unidades, SUM(vi.quantidade * vi.preco_unit_cents) AS faturamento
           FROM venda_item vi
           JOIN venda v ON v.id = vi.venda_id
           JOIN produto_variante pv ON pv.id = vi.variante_id
           WHERE v.deleted_at IS NULL AND vi.deleted_at IS NULL AND v.data >= ? AND v.data < ?
           GROUP BY pv.id
           ORDER BY unidades DESC
           LIMIT 1`,
          [inicioMes, fimMes],
        ),
        db.query<{ nome: string; atual: number; minimo: number; unidade: string }>(
          `SELECT nome, estoque_atual AS atual, estoque_minimo AS minimo, unidade_compra AS unidade
           FROM insumo
           WHERE deleted_at IS NULL AND ativo = 1 AND estoque_minimo > 0 AND estoque_atual <= estoque_minimo
           ORDER BY (estoque_atual - estoque_minimo) ASC
           LIMIT 5`,
        ),
        db.query<{ faturamento: number; vendas: number; lucro: number }>(
          `SELECT
             COALESCE(SUM(v.total_cents), 0) AS faturamento,
             COUNT(DISTINCT v.id) AS vendas,
             COALESCE((SELECT SUM(vi.quantidade * (vi.preco_unit_cents - vi.custo_unit_cents))
                       FROM venda_item vi JOIN venda v2 ON v2.id = vi.venda_id
                       WHERE v2.deleted_at IS NULL AND vi.deleted_at IS NULL AND v2.data >= ? AND v2.data < ?), 0) AS lucro
           FROM venda v
           WHERE v.deleted_at IS NULL AND v.data >= ? AND v.data < ?`,
          [inicioMes, fimMes, inicioMes, fimMes],
        ),
        db.query<{ total: number }>(
          `SELECT COALESCE(SUM(valor_cents), 0) AS total
           FROM lancamento
           WHERE deleted_at IS NULL AND tipo = 'despesa' AND data >= ? AND data < ?`,
          [inicioMes, fimMes],
        ),
        db.query<{ nome: string; preco: number; custo: number }>(
          `SELECT pv.nome AS nome, pv.preco_cents AS preco, COALESCE(vi.custo_unit_cents, 0) AS custo
           FROM produto_variante pv
           LEFT JOIN venda_item vi ON vi.variante_id = pv.id AND vi.deleted_at IS NULL
           WHERE pv.deleted_at IS NULL
           GROUP BY pv.id
           ORDER BY pv.preco_cents DESC
           LIMIT 1`,
        ),
      ])

      if (!ativo) return
      setInsights({
        nomeUsuario: usuario[0]?.valor?.trim() || 'empreendedora',
        topProduto: topRows[0] ?? null,
        baixoEstoque: lowRows,
        faturamentoMes: finRows[0]?.faturamento ?? 0,
        vendasMes: finRows[0]?.vendas ?? 0,
        lucroMes: finRows[0]?.lucro ?? 0,
        despesasMes: despRows[0]?.total ?? 0,
        margemPadrao: Number(margem[0]?.valor ?? 40) || 40,
        melhorMargem: varRows[0] ?? null,
      })
    }
    void carregar().catch(() => undefined)
    return () => { ativo = false }
  }, [db])

  const responder = (texto: string) => {
    const q = texto.trim().toLocaleLowerCase('pt-BR')
    if (!insights) {
      setResposta('Ainda estou carregando os dados do seu negócio. Tente em instantes!')
      return
    }
    if (q.includes('vende') || q.includes('mais vendido') || q.includes('produto')) {
      if (insights.topProduto) {
        setResposta(
          `Neste mês, o produto líder é "${insights.topProduto.nome}", com ${insights.topProduto.unidades} unidade(s) vendida(s) e ${formatBRL(insights.topProduto.faturamento)} em faturamento.`,
        )
      } else {
        setResposta('Ainda não há vendas registradas neste mês. Que tal fazer uma venda na aba Vendas?')
      }
      return
    }
    if (q.includes('faltar') || q.includes('ingrediente') || q.includes('estoque') || q.includes('insumo')) {
      if (insights.baixoEstoque.length) {
        const lista = insights.baixoEstoque.map((i) => `${i.nome} (${i.atual} ${i.unidade})`).join(', ')
        setResposta(`Atenção: ${insights.baixoEstoque.length} insumo(s) estão no mínimo ou abaixo: ${lista}. Vale planejar a reposição em Compras!`)
      } else {
        setResposta('Tudo tranquilo por aqui! Nenhum insumo ativo está abaixo do estoque mínimo configurado.')
      }
      return
    }
    if (q.includes('preço') || q.includes('preco') || q.includes('margem') || q.includes('precific')) {
      if (insights.melhorMargem && insights.melhorMargem.custo > 0) {
        const sugerido = Math.round(insights.melhorMargem.custo * (1 + insights.margemPadrao / 100))
        setResposta(
          `Com sua margem padrão de ${insights.margemPadrao}%, para "${insights.melhorMargem.nome}" (custo ${formatBRL(insights.melhorMargem.custo)}), o preço sugerido é ${formatBRL(sugerido)}. Abra Precificação para simular aumentos.`,
        )
      } else {
        setResposta(
          `Sua margem padrão configurada é de ${insights.margemPadrao}%. Acesse a tela de Precificação para simular o custo exato de cada receita e definir o preço ideal.`,
        )
      }
      return
    }
    if (q.includes('lucro') || q.includes('faturamento') || q.includes('mês') || q.includes('mes') || q.includes('resumo')) {
      const margemReal = insights.faturamentoMes > 0
        ? Math.round((insights.lucroMes / insights.faturamentoMes) * 100)
        : 0
      setResposta(
        `Resumo deste mês: ${insights.vendasMes} venda(s), faturamento de ${formatBRL(insights.faturamentoMes)}, despesas de ${formatBRL(insights.despesasMes)} e lucro bruto estimado de ${formatBRL(insights.lucroMes)} (${margemReal}% de margem).`,
      )
      return
    }
    setResposta(
      `Sobre "${texto}": você tem ${insights.vendasMes} venda(s) este mês, ${formatBRL(insights.faturamentoMes)} faturados e ${insights.baixoEstoque.length} alerta(s) de estoque. Pergunte sobre vendas, estoque, preços ou lucro!`,
    )
  }

  const enviar = (event: FormEvent) => {
    event.preventDefault()
    if (!pergunta.trim()) return
    responder(pergunta)
    setPergunta('')
  }

  return (
    <div className="mz-ia-page">
      <AppBar
        title="MZ IA"
        icon={<Icon name="bot" size={18} />}
        right={(
          <button
            type="button"
            className="mz-appbar-btn"
            aria-label="Fechar MZ IA"
            onClick={() => navigate('/')}
          >
            <Icon name="close" size={19} />
          </button>
        )}
      />

      <div className="mz-ia-body">
        <div className="mz-ia-bubble" role="status" aria-live="polite">
          <b>Olá {insights?.nomeUsuario || 'Maquiele'}! 👋</b>
          <p>{resposta}</p>
        </div>

        <div className="mz-ia-mascot">
          <ChefBot size={118} />
        </div>

        <div className="mz-ia-chips" role="group" aria-label="Perguntas rápidas">
          {SUGESTOES.map((chip) => (
            <button key={chip} type="button" className="mz-ia-chip" onClick={() => responder(chip)}>
              {chip}
            </button>
          ))}
        </div>

        <form className="mz-ia-input-bar" onSubmit={enviar}>
          <input
            type="text"
            value={pergunta}
            onChange={(event) => setPergunta(event.target.value)}
            placeholder="Digite sua pergunta..."
            aria-label="Pergunte à MZ IA"
            maxLength={200}
          />
          <button type="submit" className="mz-ia-send" aria-label="Enviar pergunta" disabled={!pergunta.trim()}>
            <Icon name="arrow" size={17} />
          </button>
        </form>
      </div>
    </div>
  )
}
