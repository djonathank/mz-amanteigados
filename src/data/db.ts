import { Capacitor } from '@capacitor/core'
import { CapacitorSQLite, SQLiteConnection } from '@capacitor-community/sqlite'
import init from './migrations/001_init.sql?raw'
import phase1b from './migrations/003_variant_volume.sql?raw'
import phase1d from './migrations/005_config_sync_timestamp.sql?raw'
import phases2to4 from './migrations/007_phase2_4.sql?raw'
import purchaseCancellation from './migrations/010_purchase_cancellation.sql?raw'
import removeLotTables from './migrations/011_remove_lote_tables.sql?raw'
import purchaseEditHistory from './migrations/012_purchase_edit_history.sql?raw'
import stockMovementSequence from './migrations/013_stock_movement_sequence.sql?raw'
import supplierAddress from './migrations/014_supplier_address.sql?raw'
import financialCategories from './migrations/016_financial_categories.sql?raw'
import categoryAdditionalColors from './migrations/017_category_additional_colors.sql?raw'
import ledgerDescription from './migrations/018_ledger_description.sql?raw'
import performanceIndexes from './migrations/019_performance_indexes.sql?raw'

const NOME = 'mzgestao'
const sqlite = new SQLiteConnection(CapacitorSQLite)
const web = Capacitor.getPlatform() === 'web'

export interface Db {
  query<T>(sql: string, params?: unknown[]): Promise<T[]>
  run(sql: string, params?: unknown[]): Promise<void>
  runSet(sql: string, rows: unknown[][]): Promise<void>
  transaction(fn: () => Promise<void>): Promise<void>
  clearData(): Promise<void>
}

let aberto: Promise<Db> | null = null
let persistenciaEmFila: Promise<void> = Promise.resolve()
const onChangeListeners = new Set<() => void>()
let suspenderNotificacoes = 0

async function executarSqlIndividual(conn: { execute: (sql: string) => Promise<unknown> }, sql: string) {
  const statements = sql
    .split(';')
    .map((statement) => statement.trim())
    .filter(Boolean)
  for (const statement of statements) {
    await conn.execute(`${statement};`)
  }
}

export const subscribeDatabaseChanges = (listener: () => void) => {
  onChangeListeners.add(listener)
  return () => onChangeListeners.delete(listener)
}

export async function withoutDatabaseChangeNotifications<T>(operation: () => Promise<T>): Promise<T> {
  suspenderNotificacoes++
  try {
    return await operation()
  } finally {
    suspenderNotificacoes--
  }
}

const notifyDatabaseChanged = () => {
  if (suspenderNotificacoes === 0) onChangeListeners.forEach((listener) => listener())
}

/** Abre o banco uma única vez (seguro com o StrictMode do React). */
export const openDb = (): Promise<Db> => (aberto ??= abrir())

async function abrir(): Promise<Db> {
  if (web) {
    const { defineCustomElements } = await import('jeep-sqlite/loader')
    defineCustomElements(window)
    document.body.appendChild(document.createElement('jeep-sqlite'))
    await customElements.whenDefined('jeep-sqlite')
    await sqlite.initWebStore()
  }
  const conn = await sqlite.createConnection(NOME, false, 'no-encryption', 1, false)
  await conn.open()
  await conn.execute('PRAGMA foreign_keys = ON')

  await conn.execute('CREATE TABLE IF NOT EXISTS _migracoes (versao INTEGER PRIMARY KEY)')
  const feita = await conn.query('SELECT versao FROM _migracoes WHERE versao = 1')
  const tabelasBase = await conn.query(
    "SELECT name FROM sqlite_master WHERE type='table' AND name='receita'",
  )
  if (!feita.values?.length || !tabelasBase.values?.length) {
    const sql = init.split('\n')
      .filter((l) => !l.startsWith('--') && !l.startsWith('PRAGMA'))
      .join('\n')
      .replace(/CREATE TABLE(?! IF NOT EXISTS)/gi, 'CREATE TABLE IF NOT EXISTS')
    await executarSqlIndividual(conn, sql)
    await conn.run('INSERT OR REPLACE INTO _migracoes (versao) VALUES (1)', [], false)
  }
  const feita2 = await conn.query('SELECT versao FROM _migracoes WHERE versao = 2')
  if (!feita2.values?.length) {
    await conn.run('INSERT OR REPLACE INTO _migracoes (versao) VALUES (2)', [], false)
  }
  const feita3 = await conn.query('SELECT versao FROM _migracoes WHERE versao = 3')
  if (!feita3.values?.length) {
    const cols = await conn.query('PRAGMA table_info(produto_variante)')
    if (!(cols.values ?? []).some((c: any) => c.name === 'volume_ml') && cols.values?.length) {
      const sql = phase1b.split('\n').filter((l) => !l.startsWith('--') && l.trim()).join('\n')
      await conn.execute(sql)
    } else {
      await conn.run(
        `UPDATE produto_variante SET volume_ml=peso_g
         WHERE volume_ml IS NULL AND peso_g IS NOT NULL
         AND produto_id IN (SELECT p.id FROM produto p JOIN receita r ON r.id=p.receita_id WHERE r.rendimento_unidade='ml')`,
        [],
        false,
      )
    }
    await conn.run('INSERT INTO _migracoes (versao) VALUES (3)', [], false)
  }
  // Migration scripts 004, 006, 008 and 009 were removed from the project.
  // Versions 4 and 6 only changed demo rows; 8 cleared demo rows. These
  // data-only migrations are unnecessary for databases created after their removal.
  const feita5 = await conn.query('SELECT versao FROM _migracoes WHERE versao = 5')
  if (!feita5.values?.length) {
    const cols = await conn.query('PRAGMA table_info(config)')
    if (!(cols.values ?? []).some((c: { name: string }) => c.name === 'updated_at')) {
      const sql = phase1d.split('\n').filter((l) => !l.startsWith('--') && l.trim()).join('\n')
      await conn.execute(sql)
    }
    await conn.run('INSERT INTO _migracoes (versao) VALUES (5)', [], false)
  }
  const feita7 = await conn.query('SELECT versao FROM _migracoes WHERE versao = 7')
  if (!feita7.values?.length) {
    const cols = await conn.query('PRAGMA table_info(movimento_estoque)')
    if (!(cols.values ?? []).some((c: { name: string }) => c.name === 'motivo')) {
      await conn.execute('ALTER TABLE movimento_estoque ADD COLUMN motivo TEXT')
    }
    const variantCols = await conn.query('PRAGMA table_info(produto_variante)')
    if (!(variantCols.values ?? []).some((c: { name: string }) => c.name === 'estoque_minimo')) {
      await conn.execute('ALTER TABLE produto_variante ADD COLUMN estoque_minimo REAL NOT NULL DEFAULT 0')
    }
    const indexes = phases2to4.split('\n')
      .filter((l) => !l.startsWith('--') && !l.trim().startsWith('ALTER TABLE') && l.trim())
      .join('\n')
    await conn.execute(indexes)
    await conn.run('INSERT INTO _migracoes (versao) VALUES (7)', [], false)
  }
  // Bancos antigos podem ter a migração marcada, mas sem a coluna adicionada
  // (por exemplo, se foram criados por uma versão intermediária do aplicativo).
  // Verifique o schema também quando a versão já estiver registrada para que a
  // abertura seja autocorretiva e as listagens não quebrem depois de salvar.
  const variantColumns = await conn.query('PRAGMA table_info(produto_variante)')
  if (!(variantColumns.values ?? []).some((c: { name: string }) => c.name === 'estoque_minimo')) {
    await conn.execute('ALTER TABLE produto_variante ADD COLUMN estoque_minimo REAL NOT NULL DEFAULT 0')
  }
  const insumoColumns = await conn.query('PRAGMA table_info(insumo)')
  if (!(insumoColumns.values ?? []).some((c: { name: string }) => c.name === 'quantidade_cadastro')) {
    await conn.execute('ALTER TABLE insumo ADD COLUMN quantidade_cadastro REAL')
  }
  await conn.run(
    'UPDATE insumo SET quantidade_cadastro=estoque_atual / CASE WHEN fator_compra > 0 THEN fator_compra ELSE 1 END WHERE quantidade_cadastro IS NULL',
    [], false,
  )
  const compraColumns = await conn.query('PRAGMA table_info(compra)')
  if (!(compraColumns.values ?? []).some((c: { name: string }) => c.name === 'cancelada_em')) {
    await conn.execute('ALTER TABLE compra ADD COLUMN cancelada_em TEXT')
  }
  if (!(compraColumns.values ?? []).some((c: { name: string }) => c.name === 'motivo_cancelamento')) {
    await conn.execute('ALTER TABLE compra ADD COLUMN motivo_cancelamento TEXT')
  }
  const historicoColumns = await conn.query('PRAGMA table_info(historico_preco_insumo)')
  if (!(historicoColumns.values ?? []).some((c: { name: string }) => c.name === 'compra_id')) {
    await conn.execute('ALTER TABLE historico_preco_insumo ADD COLUMN compra_id TEXT')
  }
  const feita10 = await conn.query('SELECT versao FROM _migracoes WHERE versao = 10')
  if (!feita10.values?.length) {
    const indexes = purchaseCancellation.split('\n')
      .filter((l) => !l.startsWith('--') && !l.trim().startsWith('ALTER TABLE') && l.trim())
      .join('\n')
    await conn.execute(indexes)
    await conn.run('INSERT INTO _migracoes (versao) VALUES (10)', [], false)
  }
  const feita11 = await conn.query('SELECT versao FROM _migracoes WHERE versao = 11')
  if (!feita11.values?.length) {
    await conn.execute(removeLotTables)
    await conn.run('INSERT INTO _migracoes (versao) VALUES (11)', [], false)
  }
  const feita12 = await conn.query('SELECT versao FROM _migracoes WHERE versao = 12')
  if (!feita12.values?.length) {
    await conn.execute(purchaseEditHistory)
    await conn.run('INSERT INTO _migracoes (versao) VALUES (12)', [], false)
  }
  const movementColumns = await conn.query('PRAGMA table_info(movimento_estoque)')
  if (!(movementColumns.values ?? []).some((c: { name: string }) => c.name === 'sequencia')) {
    const sql = stockMovementSequence.split('\n').filter((l) => !l.startsWith('--') && l.trim()).join('\n')
    await conn.execute(sql)
  } else {
    await conn.execute(
      'CREATE INDEX IF NOT EXISTS idx_movimento_estoque_data_sequencia ON movimento_estoque(item_tipo, item_id, data, sequencia)',
    )
  }
  const feita13 = await conn.query('SELECT versao FROM _migracoes WHERE versao = 13')
  if (!feita13.values?.length) {
    await conn.run('INSERT INTO _migracoes (versao) VALUES (13)', [], false)
  }
  const supplierColumns = await conn.query('PRAGMA table_info(fornecedor)')
  if (!(supplierColumns.values ?? []).some((c: { name: string }) => c.name === 'endereco')) {
    await conn.execute(supplierAddress)
  }
  const feita14 = await conn.query('SELECT versao FROM _migracoes WHERE versao = 14')
  if (!feita14.values?.length) {
    await conn.run('INSERT INTO _migracoes (versao) VALUES (14)', [], false)
  }
  const feita15 = await conn.query('SELECT versao FROM _migracoes WHERE versao = 15')
  if (!feita15.values?.length) {
    const orderColumns = await conn.query('PRAGMA table_info(encomenda)')
    if ((orderColumns.values ?? []).some((column: { name: string }) => column.name === 'sinal_cents')) {
      await conn.execute('ALTER TABLE encomenda DROP COLUMN sinal_cents')
    }
    await conn.run(
      `UPDATE lancamento SET categoria='Pagamento de encomenda', updated_at=datetime('now')
       WHERE origem_tipo='encomenda' AND categoria='Sinal de encomenda'`,
      [],
      false,
    )
    await conn.run('INSERT INTO _migracoes (versao) VALUES (15)', [], false)
  }
  const feita16 = await conn.query('SELECT versao FROM _migracoes WHERE versao = 16')
  if (!feita16.values?.length) {
    await conn.execute(financialCategories)
    await conn.run('INSERT INTO _migracoes (versao) VALUES (16)', [], false)
  }
  const categoryColumns = await conn.query('PRAGMA table_info(categoria_financeira)')
  if (!(categoryColumns.values ?? []).some((column: { name: string }) => column.name === 'cores_adicionais')) {
    await conn.execute(categoryAdditionalColors)
  }
  const feita17 = await conn.query('SELECT versao FROM _migracoes WHERE versao = 17')
  if (!feita17.values?.length) {
    await conn.run('INSERT INTO _migracoes (versao) VALUES (17)', [], false)
  }
  const ledgerColumns = await conn.query('PRAGMA table_info(lancamento)')
  if (!(ledgerColumns.values ?? []).some((column: { name: string }) => column.name === 'descricao')) {
    await conn.execute(ledgerDescription)
  }
  const feita18 = await conn.query('SELECT versao FROM _migracoes WHERE versao = 18')
  if (!feita18.values?.length) {
    await conn.run('INSERT INTO _migracoes (versao) VALUES (18)', [], false)
  }
  const feita19 = await conn.query('SELECT versao FROM _migracoes WHERE versao = 19')
  if (!feita19.values?.length) {
    await executarSqlIndividual(conn, performanceIndexes)
    await conn.run('INSERT INTO _migracoes (versao) VALUES (19)', [], false)
  }
  const vendaColumns = await conn.query('PRAGMA table_info(venda)')
  if (!(vendaColumns.values ?? []).some((column: { name: string }) => column.name === 'kit_sacola_qtd')) {
    await conn.execute('ALTER TABLE venda ADD COLUMN kit_sacola_qtd INTEGER NOT NULL DEFAULT 0')
  }
  const encomendaColumns = await conn.query('PRAGMA table_info(encomenda)')
  if (!(encomendaColumns.values ?? []).some((column: { name: string }) => column.name === 'kit_sacola_qtd')) {
    await conn.execute('ALTER TABLE encomenda ADD COLUMN kit_sacola_qtd INTEGER NOT NULL DEFAULT 0')
  }
  const feita20 = await conn.query('SELECT versao FROM _migracoes WHERE versao = 20')
  if (!feita20.values?.length) {
    await conn.run('INSERT INTO _migracoes (versao) VALUES (20)', [], false)
  }
  const varianteColumns = await conn.query('PRAGMA table_info(produto_variante)')
  if (!(varianteColumns.values ?? []).some((column: { name: string }) => column.name === 'rotulo2_insumo_id')) {
    await conn.execute('ALTER TABLE produto_variante ADD COLUMN rotulo2_insumo_id TEXT')
  }
  const feita21 = await conn.query('SELECT versao FROM _migracoes WHERE versao = 21')
  if (!feita21.values?.length) {
    await conn.run('INSERT INTO _migracoes (versao) VALUES (21)', [], false)
  }
  let emTransacao = false
  const persistir = async () => {
    if (!web) return
    // jeep-sqlite keeps the open database in memory until it is saved to its
    // IndexedDB store. Serialize writes so concurrent repository operations
    // cannot race while taking snapshots of the same database.
    const proximaGravacao = persistenciaEmFila
      .catch(() => undefined)
      .then(() => sqlite.saveToStore(NOME))
    persistenciaEmFila = proximaGravacao
    await proximaGravacao
  }
  const rollbackTransacaoAtiva = async () => {
    if ((await conn.isTransactionActive()).result) await conn.rollbackTransaction()
  }
  const db: Db = {
    async query<T>(sql: string, params: unknown[] = []) {
      return ((await conn.query(sql, params as any[])).values ?? []) as T[]
    },
    async run(sql: string, params: unknown[] = []) {
      await conn.run(sql, params as any[], false)
      if (!emTransacao) {
        await persistir()
        notifyDatabaseChanged()
      }
    },
    async runSet(sql: string, rows: unknown[][]) {
      if (!rows.length) return
      await conn.executeSet(rows.map((values) => ({ statement: sql, values })), false)
      if (!emTransacao) {
        await persistir()
        notifyDatabaseChanged()
      }
    },
    async transaction(fn: () => Promise<void>) {
      await conn.beginTransaction()
      emTransacao = true
      try {
        await fn()
        await conn.commitTransaction()
      } catch (error) {
        try {
          await rollbackTransacaoAtiva()
        } catch (rollbackError) {
          throw new AggregateError([error, rollbackError], 'A transação falhou e também não foi possível desfazê-la.')
        }
        throw error
      } finally {
        emTransacao = false
      }
      await persistir()
      notifyDatabaseChanged()
    },
    async clearData() {
      const tables = await conn.query(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name != '_migracoes'",
      )
      await conn.beginTransaction()
      emTransacao = true
      try {
        await conn.execute('PRAGMA defer_foreign_keys = ON', false)
        for (const { name } of [...((tables.values ?? []) as { name: string }[])].reverse()) {
          const quotedName = `"${name.replaceAll('"', '""')}"`
          await conn.run(`DELETE FROM ${quotedName}`, [], false)
        }
        await conn.commitTransaction()
      } catch (error) {
        try {
          await rollbackTransacaoAtiva()
        } catch (rollbackError) {
          throw new AggregateError([error, rollbackError], 'A limpeza falhou e também não foi possível desfazê-la.')
        }
        throw error
      } finally {
        emTransacao = false
      }
      await persistir()
      notifyDatabaseChanged()
    },
  }
  // Persist the initial schema and migrations too, so reopening the web app
  // resumes the same local database before any cloud sync is available.
  await persistir()
  return db
}
