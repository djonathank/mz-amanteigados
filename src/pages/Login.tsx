import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useDb } from '../data/DbContext'
import { useGoogleSync } from '../data/GoogleSyncContext'
import { salvarConfig } from '../data/repos'
import { GoogleLogo } from './BrandArt'

export default function Login() {
  const db = useDb()
  const google = useGoogleSync()
  const navigate = useNavigate()
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  const conectarGoogle = async () => {
    if (salvando || google.sincronizando) return
    setErro('')
    setSalvando(true)
    try {
      const conta = await google.conectar()
      const nomePerfil = conta.nome || conta.email.split('@')[0]
      await salvarConfig(db, { nome_usuario: nomePerfil })
      navigate('/', { replace: true })
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e))
      setSalvando(false)
    }
  }

  return (
    <div className="mz-login">
      <header className="mz-login-brand">
        <div className="mz-login-avatar-ring">
          <img src="/assets/logoapp.jpeg" alt="MZ Bolachas da Maquiele" />
        </div>
        <h1>MZ Gestão 2.0</h1>
        <span>MZ Bolachas Amanteigadas da Maquiele</span>
      </header>

      <form className="mz-login-card" onSubmit={(event) => { event.preventDefault(); void conectarGoogle() }}>
        <div className="mz-login-card-header">
          <h2>Bem-vinda de volta!</h2>
          <p>Acesse exclusivamente com sua conta Google para sincronizar sua planilha.</p>
        </div>

        {(erro || google.erro) && <p className="notice error" role="alert">{erro || google.erro}</p>}

        <button
          className="mz-google-btn"
          type="submit"
          disabled={salvando || google.sincronizando}
          data-testid="login.google"
        >
          <GoogleLogo size={18} />
          <span>{salvando || google.sincronizando ? 'Conectando e carregando...' : 'Continuar com o Google'}</span>
        </button>

        <div className="mz-login-info">
          <span aria-hidden="true">☁️</span>
          <span>Seus dados, receitas e backups ficam vinculados ao seu Google Drive.</span>
        </div>
      </form>

      <footer className="mz-login-footer">
        Feito com amor • Acesso único via Google
      </footer>
    </div>
  )
}
