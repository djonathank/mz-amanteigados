import { describe, expect, it } from 'vitest'
import type { Db } from './db'
import { registrarVenda } from './repos'
import { entregarEncomenda, salvarEncomenda } from './phase3'

function fakeKitDb() {
  const calls: { sql: string; params: unknown[] }[] = []
  const insumos: Record<string, { estoque_atual: number; custo_medio: number }> = {
    sacola: { estoque_atual: 10, custo_medio: 50 },
    adesivo1: { estoque_atual: 20, custo_medio: 15 },
    adesivo2: { estoque_atual: 20, custo_medio: 10 },
  }
  const db: Db = {
    async query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
      if (sql.includes('SELECT valor FROM config WHERE chave=?')) return [{ valor: '0' }] as T[]
      if (sql.includes('FROM config WHERE chave IN')) {
        return [
          { chave: 'kit_sacola_sacola_id', valor: 'sacola' },
          { chave: 'kit_sacola_adesivo1_id', valor: 'adesivo1' },
          { chave: 'kit_sacola_adesivo2_id', valor: 'adesivo2' },
        ] as T[]
      }
      if (sql.includes('FROM produto_variante v JOIN produto p')) {
        return [{
          id: 'var-1', produto_id: 'p1', produto_nome: 'Bolacha', receita_id: 'rec-1',
          nome: '300g', peso_g: 300, volume_ml: null, unidades_por_pacote: 1,
          embalagem_insumo_id: null, rotulo_insumo_id: null, preco_cents: 2500, estoque_atual: 10,
        }] as T[]
      }
      if (sql.includes('SELECT rendimento_qtd, rendimento_unidade, perda_pct FROM receita')) return [] as T[]
      if (sql.includes('SELECT estoque_atual, custo_medio FROM insumo WHERE id=?')) {
        const id = String(params[0])
        return (insumos[id] ? [insumos[id]] : []) as T[]
      }
      if (sql.includes('SELECT COALESCE(MAX(sequencia), 0)')) return [{ proxima: 1 }] as T[]
      if (sql.includes('FROM encomenda WHERE id=?')) {
        return [{ status: 'pedido', total_cents: 2500, cliente_id: 'c1', kit_sacola_qtd: 2 }] as T[]
      }
      if (sql.includes('FROM encomenda_item WHERE encomenda_id=?')) {
        return [{ variante_id: 'var-1', quantidade: 3, preco_unit_cents: 2500 }] as T[]
      }
      if (sql.includes('FROM produto_variante v') || sql.includes('FROM produto_variante')) {
        return [{
          id: 'var-1', produto_id: 'p1', produto_nome: 'Bolacha', receita_id: 'rec-1',
          nome: '300g', peso_g: 300, volume_ml: null, unidades_por_pacote: 1,
          embalagem_insumo_id: null, rotulo_insumo_id: null, preco_cents: 2500, estoque_atual: 10,
        }] as T[]
      }
      if (sql.includes('FROM receita WHERE deleted_at IS NULL')) {
        return [{ id: 'rec-1', nome: 'Massa', rendimento_qtd: 300, rendimento_unidade: 'g', perda_pct: 0, tempo_min: 10 }] as T[]
      }
      if (sql.includes('FROM insumo WHERE deleted_at IS NULL')) return [] as T[]
      if (sql.includes('FROM receita_item WHERE deleted_at IS NULL')) return [] as T[]
      if (sql.includes('FROM config')) return [] as T[]
      return [] as T[]
    },
    async run(sql: string, params: unknown[] = []) {
      calls.push({ sql, params })
      if (sql.startsWith('UPDATE insumo SET estoque_atual=?')) {
        const [novoEstoque, , id] = params as [number, string, string]
        if (insumos[id]) insumos[id].estoque_atual = novoEstoque
      }
    },
    async runSet() {},
    async transaction(fn) { await fn() },
    async clearData() {},
  }
  return { db, calls, insumos }
}

describe('Kit sacola na venda e encomenda', () => {
  it('deducts 1 bag and 2 stickers per kit without changing sale total', async () => {
    const { db, calls, insumos } = fakeKitDb()
    await registrarVenda(db, {
      forma: 'pix',
      clienteId: 'c1',
      kitSacolaQtd: 2,
      itens: [{ varianteId: 'var-1', quantidade: 3, precoCents: 2500, custoCents: 1000 }],
    })
    expect(insumos.sacola.estoque_atual).toBe(8)
    expect(insumos.adesivo1.estoque_atual).toBe(18)
    expect(insumos.adesivo2.estoque_atual).toBe(18)

    const vendaInsert = calls.find((c) => c.sql.includes('INSERT INTO venda '))
    expect(vendaInsert?.params[5]).toBe(7500) // total_cents unchanged
    expect(vendaInsert?.params[8]).toBe(2) // kit_sacola_qtd

    const kitMovements = calls.filter((c) => c.sql.includes('INSERT INTO movimento_estoque') && c.params[8] === 'Kit sacola na venda')
    expect(kitMovements).toHaveLength(3)
    expect(kitMovements.map((m) => [m.params[2], m.params[4]])).toEqual([
      ['sacola', -2],
      ['adesivo1', -2],
      ['adesivo2', -2],
    ])
  })

  it('skips kit deduction when kitSacolaQtd is 0', async () => {
    const { db, insumos } = fakeKitDb()
    await registrarVenda(db, {
      forma: 'dinheiro',
      clienteId: 'c1',
      kitSacolaQtd: 0,
      itens: [{ varianteId: 'var-1', quantidade: 1, precoCents: 2500, custoCents: 1000 }],
    })
    expect(insumos.sacola.estoque_atual).toBe(10)
    expect(insumos.adesivo1.estoque_atual).toBe(20)
    expect(insumos.adesivo2.estoque_atual).toBe(20)
  })

  it('persists kitSacolaQtd on salvarEncomenda and deducts on entregarEncomenda', async () => {
    const { db, calls, insumos } = fakeKitDb()
    await salvarEncomenda(db, {
      clienteId: 'c1',
      dataEntrega: '2026-12-31',
      kitSacolaQtd: 2,
      itens: [{ varianteId: 'var-1', quantidade: 3, precoUnitCents: 2500 }],
    })
    const encomendaInsert = calls.find((c) => c.sql.includes('INSERT INTO encomenda '))
    expect(encomendaInsert?.params[5]).toBe(2)

    await entregarEncomenda(db, { encomendaId: 'enc-1', forma: 'pix' })
    expect(insumos.sacola.estoque_atual).toBe(8)
    expect(insumos.adesivo1.estoque_atual).toBe(18)
    expect(insumos.adesivo2.estoque_atual).toBe(18)
  })
})
