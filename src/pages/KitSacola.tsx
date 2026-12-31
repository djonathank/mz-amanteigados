import { useEffect, useState } from 'react'
import { useDb } from '../data/DbContext'
import { lerConfig, listarInsumos, salvarConfig, type InsumoRow } from '../data/repos'
import { AppBar } from './BrandArt'
import { CarregandoLinhas, MensagemModal, Selecao } from './ui'

export default function KitSacola() {
  const db = useDb()
  const [insumos, setInsumos] = useState<InsumoRow[]>([])
  const [sacolaId, setSacolaId] = useState('')
  const [adesivo1Id, setAdesivo1Id] = useState('')
  const [adesivo2Id, setAdesivo2Id] = useState('')
  const [carregando, setCarregando] = useState(true)
  const [salvando, setSalvando] = useState(false)
  const [confirmacao, setConfirmacao] = useState('')
  const [erro, setErro] = useState('')

  useEffect(() => {
    let ativo = true
    void Promise.all([lerConfig(db), listarInsumos(db)]).then(([config, insumoRows]) => {
      if (!ativo) return
      setInsumos(insumoRows)
      setSacolaId(config.kit_sacola_sacola_id ?? '')
      setAdesivo1Id(config.kit_sacola_adesivo1_id ?? '')
      setAdesivo2Id(config.kit_sacola_adesivo2_id ?? '')
    }).catch((error) => {
      if (ativo) setErro(error instanceof Error ? error.message : String(error))
    }).finally(() => {
      if (ativo) setCarregando(false)
    })
    return () => { ativo = false }
  }, [db])

  const salvar = async () => {
    if (salvando) return
    setSalvando(true)
    setErro('')
    try {
      await salvarConfig(db, {
        kit_sacola_sacola_id: sacolaId,
        kit_sacola_adesivo1_id: adesivo1Id,
        kit_sacola_adesivo2_id: adesivo2Id,
      })
      setConfirmacao('Kit Sacola padrão salvo.')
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
      <AppBar title="Kit Sacola (brinde)" backTo="/mais" />
      <div className="mz-content">
        {carregando ? <div className="cd"><CarregandoLinhas quantidade={3} /></div> : (
          <div className="cd">
            <p className="sb">Insumos baixados apenas quando a venda for concretizada (ou na entrega da encomenda), sem alterar o preço ao cliente.</p>
            <div className="settings-grid costs-settings-grid">
              <Selecao rotulo="Sacola (1 por kit)" id="kit.sacola-id" valor={sacolaId}
                onChange={(value) => { setSacolaId(value); setConfirmacao(''); setErro('') }}
                opcoes={[['', 'Não usar'], ...insumos.filter((i) => i.tipo === 'embalagem').map((i) => [i.id, i.nome] as [string, string])]} />
              <Selecao rotulo="Rótulo 1" id="kit.adesivo1-id" valor={adesivo1Id}
                onChange={(value) => { setAdesivo1Id(value); setConfirmacao(''); setErro('') }}
                opcoes={[['', 'Não usar'], ...insumos.filter((i) => i.tipo === 'rotulo' && i.id !== adesivo2Id).map((i) => [i.id, i.nome] as [string, string])]} />
              <Selecao rotulo="Rótulo 2" id="kit.adesivo2-id" valor={adesivo2Id}
                onChange={(value) => { setAdesivo2Id(value); setConfirmacao(''); setErro('') }}
                opcoes={[['', 'Não usar'], ...insumos.filter((i) => i.tipo === 'rotulo' && i.id !== adesivo1Id).map((i) => [i.id, i.nome] as [string, string])]} />
            </div>
            <button className="bt mz-btn-dark" disabled={salvando} data-testid="kit-sacola.salvar" onClick={() => void salvar()}>
              {salvando ? 'Salvando...' : 'Salvar'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
