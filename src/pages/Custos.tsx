import { useEffect, useState } from 'react'
import { useDb } from '../data/DbContext'
import { lerConfig, listarInsumos, salvarConfig, type InsumoRow } from '../data/repos'
import { AppBar } from './BrandArt'
import { Campo, CarregandoLinhas, MensagemModal, Selecao } from './ui'

const NENHUM = ''
const CAMPOS: [string, string, string, 'dinheiro' | 'percentual'][] = [
  ['hora_trabalho', 'Valor da hora trabalhada (R$)', '20', 'dinheiro'],
  ['gas_lote', 'Gás e energia por hora (R$)', '3.5', 'dinheiro'],
  ['taxa_pix', 'Taxa do Pix (%)', '0', 'percentual'],
  ['taxa_cartao_credito', 'Taxa de cartão de crédito (%)', '3.5', 'percentual'],
  ['taxa_cartao_debito', 'Taxa de cartão de débito (%)', '3.5', 'percentual'],
  ['margem_padrao', 'Margem padrão (%)', '40', 'percentual'],
]

export default function Custos() {
  const db = useDb()
  const [valores, setValores] = useState<Record<string, string>>({})
  const [insumos, setInsumos] = useState<InsumoRow[]>([])
  const [sacolaId, setSacolaId] = useState('')
  const [adesivo1Id, setAdesivo1Id] = useState('')
  const [adesivo2Id, setAdesivo2Id] = useState('')
  const [confirmacao, setConfirmacao] = useState('')
  const [erro, setErro] = useState('')
  const [carregando, setCarregando] = useState(true)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    let ativo = true
    void Promise.all([lerConfig(db), listarInsumos(db)]).then(([config, insumoRows]) => {
      if (!ativo) return
      setInsumos(insumoRows)
      setSacolaId(config.kit_sacola_sacola_id ?? '')
      setAdesivo1Id(config.kit_sacola_adesivo1_id ?? '')
      setAdesivo2Id(config.kit_sacola_adesivo2_id ?? '')
      const legacy = (key: string) => config[key] === undefined ? undefined : String(Number(config[key]) / 100)
      const defaults = Object.fromEntries(CAMPOS.map(([key, , fallback]) => {
        const stored = config[key]
          ?? (key === 'gas_lote' ? legacy('gas_lote_cents')
            : key === 'hora_trabalho' ? legacy('valor_hora_cents') ?? legacy('hora_trabalho_cents')
              : undefined)
        return [key, stored ?? fallback]
      }))
      setValores(defaults)
    }).catch((error) => {
      if (ativo) setErro(error instanceof Error ? error.message : String(error))
    }).finally(() => {
      if (ativo) setCarregando(false)
    })
    return () => { ativo = false }
  }, [db])

  const valoresValidos = CAMPOS.every(([key, , , mascara]) => {
    const value = Number(valores[key])
    const limite = mascara === 'percentual' ? 100 : 999999
    return Number.isFinite(value) && value >= 0 && value <= limite
  })
  const valido = valoresValidos

  const salvar = async () => {
    if (!valido || salvando) return
    setSalvando(true)
    setErro('')
    try {
      await salvarConfig(db, {
        ...valores,
        kit_sacola_sacola_id: sacolaId,
        kit_sacola_adesivo1_id: adesivo1Id,
        kit_sacola_adesivo2_id: adesivo2Id,
      })
      setConfirmacao('Custos e taxas salvos.')
    } catch (error) {
      setErro(error instanceof Error ? error.message : String(error))
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="mz-page">
      <MensagemModal tipo="sucesso" mensagem={confirmacao} onFechar={() => setConfirmacao('')} />
      <MensagemModal tipo="erro" mensagem={erro} onFechar={() => setErro('')} />
      <AppBar title="Custos e taxas" backTo="/mais" />
      <div className="mz-content">
      <p className="sb">Valores usados para calcular o preço dos produtos</p>
      {carregando ? <div className="cd"><CarregandoLinhas quantidade={3} /></div> : (
        <div className="cd">
          <div className="settings-grid costs-settings-grid">
            {CAMPOS.map(([key, rotulo, , mascara]) => (
              <Campo key={key} rotulo={rotulo} id={`custos.${key}`} valor={valores[key] ?? ''}
                mascara={mascara}
                maximo={mascara === 'percentual' ? 100 : 999999}
                maxDigitos={mascara === 'percentual' ? 6 : 9}
                onChange={(value) => {
                  setValores((current) => ({ ...current, [key]: value }))
                  setConfirmacao('')
                  setErro('')
                }} />
            ))}
          </div>
          <h2 style={{ marginTop: 20 }}>Kit sacola da venda (brinde)</h2>
          <p className="sb">Insumos baixados automaticamente a cada unidade de Kit Sacola na venda ou encomenda, sem alterar o preço ao cliente.</p>
          <div className="settings-grid costs-settings-grid">
            <Selecao rotulo="Sacola (1 por kit)" id="custos.kit-sacola" valor={sacolaId}
              onChange={(value) => { setSacolaId(value); setConfirmacao(''); setErro('') }}
              opcoes={[[NENHUM, 'Não usar'], ...insumos.filter((i) => i.tipo === 'embalagem').map((i) => [i.id, i.nome] as [string, string])]} />
            <Selecao rotulo="Adesivo 1 (1 por kit)" id="custos.kit-adesivo1" valor={adesivo1Id}
              onChange={(value) => { setAdesivo1Id(value); setConfirmacao(''); setErro('') }}
              opcoes={[[NENHUM, 'Não usar'], ...insumos.filter((i) => i.tipo === 'rotulo' || i.tipo === 'embalagem').map((i) => [i.id, i.nome] as [string, string])]} />
            <Selecao rotulo="Adesivo 2 (1 por kit)" id="custos.kit-adesivo2" valor={adesivo2Id}
              onChange={(value) => { setAdesivo2Id(value); setConfirmacao(''); setErro('') }}
              opcoes={[[NENHUM, 'Não usar'], ...insumos.filter((i) => i.tipo === 'rotulo' || i.tipo === 'embalagem').map((i) => [i.id, i.nome] as [string, string])]} />
          </div>
          <button className="bt mz-btn-dark" disabled={!valido || salvando} data-testid="custos.salvar" onClick={() => void salvar()}>
            {salvando ? 'Salvando...' : 'Salvar'}
          </button>
          {!valoresValidos && <p className="notice">Percentuais devem ficar entre 0% e 100%; valores em reais, entre R$ 0,00 e R$ 999.999,00.</p>}
        </div>
      )}
      </div>
    </div>
  )
}
