CREATE TABLE IF NOT EXISTS variante_componente (
  id TEXT PRIMARY KEY,
  variante_id TEXT NOT NULL REFERENCES produto_variante(id),
  insumo_id TEXT NOT NULL REFERENCES insumo(id),
  quantidade REAL NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at TEXT,
  device_id TEXT
);
CREATE INDEX IF NOT EXISTS idx_variante_componente_variante ON variante_componente(variante_id, deleted_at);
CREATE TABLE IF NOT EXISTS venda_item_componente (
  id TEXT PRIMARY KEY,
  venda_item_id TEXT NOT NULL REFERENCES venda_item(id),
  insumo_id TEXT NOT NULL REFERENCES insumo(id),
  quantidade REAL NOT NULL,
  custo_unit REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at TEXT,
  device_id TEXT
);
CREATE INDEX IF NOT EXISTS idx_venda_item_componente_item ON venda_item_componente(venda_item_id);
INSERT INTO variante_componente (id, variante_id, insumo_id, quantidade)
SELECT lower(hex(randomblob(16))), v.id, v.embalagem_insumo_id, 1 FROM produto_variante v
WHERE v.embalagem_insumo_id IS NOT NULL AND v.deleted_at IS NULL;
INSERT INTO variante_componente (id, variante_id, insumo_id, quantidade)
SELECT lower(hex(randomblob(16))), v.id, v.rotulo_insumo_id, 1 FROM produto_variante v
WHERE v.rotulo_insumo_id IS NOT NULL AND v.deleted_at IS NULL;
