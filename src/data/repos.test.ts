import { describe, expect, it, vi } from 'vitest'
import type { Db } from './db'
import { salvarConfig, salvarInsumo, salvarProduto, salvarReceita } from './repos'

function fakeDb(queryRows: (sql: string) => unknown[] = () => []) {
  const calls: { sql: string; params: unknown[] }[] = []
  const db = {
    query: vi.fn(async (sql: string) => queryRows(sql)),
    run: vi.fn(async (sql: string, params: unknown[] = []) => { calls.push({ sql, params }) }),
    transaction: vi.fn(async (fn: () => Promise<void>) => { await fn() }),
  } as unknown as Db
  return { db, calls }
}

describe('salvarInsumo', () => {
  it('rejects names shorter than 2 or longer than 60 characters', async () => {
    const f = fakeDb()
    await expect(salvarInsumo(f.db, { nome: 'A', unidade: 'kg' })).rejects.toThrow(/2 e 60/)
    await expect(salvarInsumo(f.db, { nome: 'A'.repeat(61), unidade: 'kg' })).rejects.toThrow(/2 e 60/)
  })

  it.each(['farinha', 'FARINHA', 'Farinha'])('saves "%s" as "Farinha"', async (nome) => {
    const f = fakeDb()
    await salvarInsumo(f.db, { nome, unidade: 'kg', quantidade: 2, totalCents: 5000 })
    const insert = f.calls.find((call) => call.sql.includes('INSERT INTO insumo'))
    expect(insert?.params[1]).toBe('Farinha')
  })

  describe('salvarProduto', () => {
    it('rejects product names longer than 200 characters', async () => {
      const f = fakeDb()
      await expect(salvarProduto(f.db, {
        nome: 'A'.repeat(201),
        receitaId: 'recipe',
        variantes: [{ nome: 'Pacote', unidades: 1, precoCents: 500 }],
      })).rejects.toThrow('até 200 caracteres')
    })

    it('rejects variant names longer than 200 characters', async () => {
      const f = fakeDb()
      await expect(salvarProduto(f.db, {
        nome: 'Bolacha',
        receitaId: 'recipe',
        variantes: [{ nome: 'A'.repeat(201), unidades: 1, precoCents: 500 }],
      })).rejects.toThrow('até 200 caracteres')
    })

    it('normalizes package variant names such as "Pacote 150g"', async () => {
      const f = fakeDb((sql) => sql.includes('SELECT rendimento_unidade FROM receita')
        ? [{ rendimento_unidade: 'un' }]
        : [])
      await salvarProduto(f.db, {
        nome: 'Bolacha',
        receitaId: 'recipe',
        variantes: [
          { nome: 'PACOTE 150G', unidades: 1, precoCents: 500 },
          { nome: 'pacote 300g', unidades: 1, precoCents: 900 },
        ],
      })
      const variantes = f.calls.filter((call) => call.sql.includes('INSERT INTO produto_variante'))
      expect(variantes.map((variant) => variant.params[2])).toEqual(['Pacote 150g', 'Pacote 300g'])
    })
  })

  describe('salvarConfig', () => {
    it('accepts the maximum currency and percentage settings', async () => {
      const f = fakeDb()
      await salvarConfig(f.db, {
        gas_lote: '999999',
        hora_trabalho: '999999',
        taxa_pix: '100',
        taxa_cartao_credito: '100',
        taxa_cartao_debito: '100',
        margem_padrao: '100',
      })
      expect(f.calls.find((call) => call.params[0] === 'gas_lote_cents')?.params[1]).toBe('99999900')
      expect(f.calls.find((call) => call.params[0] === 'valor_hora_cents')?.params[1]).toBe('99999900')
    })

    it.each([
      { gas_lote: '1000000' },
      { hora_trabalho: '1000000' },
      { taxa_pix: '100.01' },
      { margem_padrao: '-1' },
    ])('rejects out-of-range settings %#', (values) => {
      const f = fakeDb()
      expect(() => salvarConfig(f.db, values)).toThrow()
    })
  })

  describe('salvarReceita', () => {
    it.each(['A', 'Massa-boa', 'Massa 1'])('rejects invalid recipe name "%s"', async (nome) => {
      const f = fakeDb()
      await expect(salvarReceita(f.db, {
        nome,
        rendimento: 100,
        rendimentoUnidade: 'g',
        perdaPct: 0,
        itens: [{ insumoId: 'flour', quantidadeBase: 100 }],
      })).rejects.toThrow(/nome, rendimento/)
    })
  })

  it('saves an optional minimum stock threshold when registering an ingredient', async () => {
    const f = fakeDb()
    await salvarInsumo(f.db, {
      nome: 'Farinha', unidade: 'kg', quantidade: 2, totalCents: 5000, estoqueMinimo: 750,
    })
    const insert = f.calls.find((call) => call.sql.includes('INSERT INTO insumo'))
    expect(insert?.sql).toContain('estoque_minimo')
    expect(insert?.params[8]).toBe(750)
  })

  it.each(['farinha de trigo', 'FARINHA DE TRIGO', 'Farinha de Trigo'])(
    'saves "%s" as "Farinha De Trigo"',
    async (nome) => {
      const f = fakeDb()
      await salvarInsumo(f.db, { nome, unidade: 'kg', quantidade: 2, totalCents: 5000 })
      const insert = f.calls.find((call) => call.sql.includes('INSERT INTO insumo'))
      expect(insert?.params[1]).toBe('Farinha De Trigo')
    },
  )

  it('normalizes the name when editing without updating its cost', async () => {
    const f = fakeDb((sql) => sql.includes('FROM insumo WHERE id=?')
      ? [{ unidade_base: 'g', unidade_compra: 'kg', fator_compra: 1000, estoque_atual: 1000, estoque_minimo: 0, tipo: 'ingrediente' }]
      : [])
    await salvarInsumo(f.db, { id: 'flour', nome: 'FARINHA DE TRIGO', unidade: 'kg' })
    const update = f.calls.find((call) => call.sql.includes('UPDATE insumo SET nome'))
    expect(update?.params[0]).toBe('Farinha De Trigo')
  })

  it('updates the optional stock threshold without changing ingredient cost', async () => {
    const f = fakeDb((sql) => sql.includes('FROM insumo WHERE id=?')
      ? [{ unidade_base: 'g', unidade_compra: 'kg', fator_compra: 1000, estoque_atual: 1000, estoque_minimo: 0, tipo: 'ingrediente' }]
      : [])
    await salvarInsumo(f.db, { id: 'flour', nome: 'Farinha', unidade: 'kg', estoqueMinimo: 500 })
    const update = f.calls.find((call) => call.sql.includes('UPDATE insumo SET nome'))
    expect(update?.sql).toContain('estoque_minimo=?')
    expect(update?.params[7]).toBe(500)
  })
})
