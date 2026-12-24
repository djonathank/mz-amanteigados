import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useDb } from '../data/DbContext'
import { useGoogleSync } from '../data/GoogleSyncContext'
import { lerConfig, salvarConfig } from '../data/repos'
import { AVATAR_DEFAULT, carregarAvatar } from './avatar'
import { AppBar } from './BrandArt'
import { ConfirmacaoAcao, MensagemModal } from './ui'
import { criarBackup, importarBackup, LIMITE_BACKUP_BYTES, validarBackup } from '../data/backup'

const normalizarNomeUsuario = (valor: string) =>
  valor.replace(/[^\p{L}\s]/gu, '').replace(/\s+/g, ' ').slice(0, 60)

export default function MenuUsuario() {
  const db = useDb()
  const google = useGoogleSync()
  const navigate = useNavigate()
  const location = useLocation()

  const [nome, setNome] = useState('')
  const [carregandoPerfil, setCarregandoPerfil] = useState(true)
  const [salvandoNome, setSalvandoNome] = useState(false)
  const [erro, setErro] = useState('')
  const [mensagem, setMensagem] = useState('')
  const [avatar, setAvatar] = useState(carregarAvatar)
  const [salvandoAvatar, setSalvandoAvatar] = useState(false)
  const [confirmarReconexao, setConfirmarReconexao] = useState(false)
  const [backupPendente, setBackupPendente] = useState<{
    texto: string
    total: number
  } | null>(null)
  const [confirmarLimpeza, setConfirmarLimpeza] = useState(false)

  const seletorImagem = useRef<HTMLInputElement>(null)
  const seletorBackup = useRef<HTMLInputElement>(null)
  const nomeOriginal = useRef('')
  const [erroGoogleFechado, setErroGoogleFechado] = useState('')

  // Navegação inteligente: retorna para a tela de origem.
  const voltarConfiguracoes = () => {
    const state = location.state as { from?: unknown } | null
    const origem = state?.from

    const rotasPermitidas = ['/', '/mais']

    if (typeof origem === 'string' && rotasPermitidas.includes(origem)) {
      navigate(origem, { replace: true })
      return
    }

    const indiceHistorico = window.history.state?.idx

    if (
      typeof indiceHistorico === 'number' &&
      indiceHistorico > 0
    ) {
      navigate(-1)
      return
    }

    // Acesso direto, sem histórico válido.
    navigate('/mais', { replace: true })
  }

  useEffect(() => {
    setErroGoogleFechado('')
  }, [google.erro])

  useEffect(() => {
    let ativo = true

    void lerConfig(db)
      .then((config) => {
        if (ativo) {
          const nomeCarregado = normalizarNomeUsuario(
            config.nome_usuario ||
            google.nome ||
            google.email.split('@')[0] ||
            ''
          )

          nomeOriginal.current = nomeCarregado
          setNome(nomeCarregado)
        }
      })
      .catch((error) => {
        if (ativo) {
          setErro(error instanceof Error ? error.message : String(error))
        }
      })
      .finally(() => {
        if (ativo) setCarregandoPerfil(false)
      })

    return () => {
      ativo = false
    }
  }, [db, google.email, google.nome])

  useEffect(() => {
    if (!mensagem) return

    const timeout = window.setTimeout(() => setMensagem(''), 5000)

    return () => window.clearTimeout(timeout)
  }, [mensagem])

  const salvarNome = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    const nomeSalvo = nome.trim()

    if (
      nomeSalvo.length < 2 ||
      nomeSalvo.length > 60 ||
      normalizarNomeUsuario(nomeSalvo) !== nomeSalvo
    ) {
      setErro('O nome deve ter de 2 a 60 letras e espaços.')
      setMensagem('')
      return
    }

    setErro('')
    setMensagem('')
    setSalvandoNome(true)

    try {
      await salvarConfig(db, { nome_usuario: nomeSalvo })

      nomeOriginal.current = nomeSalvo
      setNome(nomeSalvo)
      setMensagem('Nome atualizado com sucesso!')
    } catch (error) {
      setErro(error instanceof Error ? error.message : String(error))
    } finally {
      setSalvandoNome(false)
    }
  }

  const desconectar = async () => {
    setErro('')

    try {
      await google.desconectar()

      navigate('/login', {
        replace: true,
        state: { login: true }
      })
    } catch (error) {
      setErro(error instanceof Error ? error.message : String(error))
    }
  }

  const reconectar = async () => {
    setConfirmarReconexao(false)
    setErro('')

    try {
      await google.reconectar()
      setMensagem('Dados locais atualizados pela planilha.')
    } catch (error) {
      setErro(error instanceof Error ? error.message : String(error))
    }
  }

  const alterarAvatar = async (event: ChangeEvent<HTMLInputElement>) => {
    const arquivo = event.currentTarget.files?.[0]
    event.currentTarget.value = ''

    if (!arquivo) return

    setErro('')
    setMensagem('')

    if (!arquivo.type.startsWith('image/')) {
      setErro('Selecione um arquivo de imagem válido.')
      return
    }

    if (arquivo.size > 10 * 1024 * 1024) {
      setErro('A imagem deve ter no máximo 10 MB.')
      return
    }

    setSalvandoAvatar(true)

    try {
      const imagemUrl = URL.createObjectURL(arquivo)
      const imagem = new Image()

      try {
        await new Promise<void>((resolve, reject) => {
          imagem.onload = () => resolve()
          imagem.onerror = () =>
            reject(new Error('Não foi possível abrir a imagem selecionada.'))

          imagem.src = imagemUrl
        })
      } finally {
        URL.revokeObjectURL(imagemUrl)
      }

      const lado = Math.min(
        imagem.naturalWidth,
        imagem.naturalHeight
      )

      if (!lado) {
        throw new Error('A imagem selecionada não possui dimensões válidas.')
      }

      const canvas = document.createElement('canvas')
      canvas.width = 512
      canvas.height = 512

      const contexto = canvas.getContext('2d')

      if (!contexto) {
        throw new Error('Não foi possível preparar a imagem neste aparelho.')
      }

      contexto.fillStyle = '#fffdf8'
      contexto.fillRect(0, 0, canvas.width, canvas.height)

      contexto.drawImage(
        imagem,
        (imagem.naturalWidth - lado) / 2,
        (imagem.naturalHeight - lado) / 2,
        lado,
        lado,
        0,
        0,
        canvas.width,
        canvas.height
      )

      const imagemRedimensionada = canvas.toDataURL('image/jpeg', 0.82)

      setAvatar(imagemRedimensionada)
      setMensagem('Imagem do avatar atualizada até o fim desta sessão.')
    } catch (error) {
      setErro(error instanceof Error ? error.message : String(error))
    } finally {
      setSalvandoAvatar(false)
    }
  }

  const restaurarAvatar = () => {
    try {
      setAvatar(AVATAR_DEFAULT)
      setMensagem('Imagem padrão restaurada.')
      setErro('')
    } catch (error) {
      setErro(error instanceof Error ? error.message : String(error))
    }
  }

  const exportarBackup = async () => {
    setErro('')

    try {
      const conteudo = await criarBackup(db)
      const arquivo = new Blob([conteudo], {
        type: 'application/json'
      })

      const url = URL.createObjectURL(arquivo)
      const link = document.createElement('a')

      link.href = url
      link.download = `mz-gestao-backup-${new Date().toISOString().slice(0, 10)}.json`
      link.click()

      URL.revokeObjectURL(url)

      setMensagem('Backup exportado com sucesso.')
    } catch (error) {
      setErro(error instanceof Error ? error.message : String(error))
    }
  }

  const restaurarBackup = async (event: ChangeEvent<HTMLInputElement>) => {
    const arquivo = event.currentTarget.files?.[0]
    event.currentTarget.value = ''

    if (!arquivo) return

    setErro('')

    try {
      if (arquivo.size > LIMITE_BACKUP_BYTES) {
        throw new Error('O arquivo de backup excede o limite de 50 MB.')
      }

      const texto = await arquivo.text()
      const preview = await validarBackup(db, texto)

      if (!preview.valido) {
        throw new Error(preview.erros.join(' '))
      }

      setBackupPendente({
        texto,
        total: preview.totalRegistros
      })
    } catch (error) {
      setErro(error instanceof Error ? error.message : String(error))
    }
  }

  const confirmarRestauracao = async () => {
    if (!backupPendente) return

    try {
      await importarBackup(db, backupPendente.texto)

      setMensagem(
        `Backup restaurado com ${backupPendente.total} registros.`
      )

      setBackupPendente(null)
    } catch (error) {
      setErro(error instanceof Error ? error.message : String(error))
    }
  }

  const limparDadosLocais = async () => {
    try {
      await db.clearData()

      setMensagem(
        'Dados locais apagados. Conecte a conta Google para restaurar a planilha.'
      )

      setConfirmarLimpeza(false)
    } catch (error) {
      setErro(error instanceof Error ? error.message : String(error))
    }
  }

  return (
    <div className="mz-page menu-user-page">

      {/* Botão Voltar inteligente */}
      <AppBar
        title="Configurações"
        onBack={voltarConfiguracoes}
      />

      <div className="mz-content">

        {/* PERFIL */}
        <section
          className="cd profile-card"
          aria-labelledby="profile-title"
        >
          <div className="profile-heading">
            <button
              className="profile-avatar-button"
              type="button"
              aria-label="Alterar imagem do avatar"
              disabled={salvandoAvatar}
              onClick={() => seletorImagem.current?.click()}
            >
              <img
                className="profile-avatar"
                src={avatar}
                alt=""
              />
            </button>

            <div>
              <h2 id="profile-title">
                {nome || 'MZ Amanteigados'}
              </h2>

              <p className="helper">
                {google.email || 'Toque na foto para personalizar.'}
              </p>
            </div>
          </div>

          <input
            ref={seletorImagem}
            className="avatar-file-input"
            type="file"
            accept="image/*"
            aria-label="Escolher imagem do avatar"
            data-testid="perfil.imagem"
            onChange={(event) => void alterarAvatar(event)}
          />

          <div className="avatar-actions">
            {avatar !== AVATAR_DEFAULT && (
              <button
                className="bt o"
                type="button"
                disabled={salvandoAvatar}
                onClick={restaurarAvatar}
              >
                Restaurar imagem padrão
              </button>
            )}
          </div>

          <form
            className="profile-name-form"
            onSubmit={(event) => void salvarNome(event)}
          >
            <label className="fl" htmlFor="nome-usuario">
              <small>Nome do usuário</small>

              <input
                id="nome-usuario"
                type="text"
                autoComplete="name"
                minLength={2}
                maxLength={60}
                required
                value={nome}
                disabled={carregandoPerfil || salvandoNome}
                placeholder="Como gostaria de ser chamado?"
                data-testid="perfil.nome"
                onChange={(event) => {
                  setNome(normalizarNomeUsuario(event.currentTarget.value))
                  setMensagem('')
                  setErro('')
                }}
              />
            </label>

            <button
              className="bt"
              type="submit"
              disabled={
                carregandoPerfil ||
                salvandoNome ||
                nome.trim().length < 2 ||
                nome.trim() === nomeOriginal.current
              }
              data-testid="perfil.salvar-nome"
            >
              {salvandoNome ? 'Salvando...' : 'Salvar'}
            </button>
          </form>
        </section>

        {/* GOOGLE E SINCRONIZAÇÃO */}
        <section
          className="cd"
          aria-labelledby="google-sync-title"
        >
          <h2 id="google-sync-title">
            Conta Google e sincronização
          </h2>

          <p className="sb">
            {google.email
              ? `Conectado como ${google.email}. Seus dados são sincronizados com uma planilha no seu Google Drive.`
              : 'Conecte sua conta Google para criar uma planilha no seu Drive e sincronizar seus dados entre aparelhos conectados à mesma conta.'}
          </p>

          {google.sincronizadoEm && (
            <p className="notice success" role="status">
              Última sincronização:{' '}
              {new Date(google.sincronizadoEm).toLocaleString('pt-BR')}
            </p>
          )}

          <div className="g">
            {!google.email ? (
              <button
                className="bt"
                disabled={google.sincronizando}
                data-testid="google.conectar"
                onClick={() =>
                  void google.conectar().catch(() => undefined)
                }
              >
                {google.sincronizando
                  ? 'Conectando e sincronizando...'
                  : 'Entrar com Google e sincronizar'}
              </button>
            ) : (
              <>
                <button
                  className="bt o"
                  disabled={google.sincronizando}
                  data-testid="google.sincronizar"
                  onClick={() =>
                    void google.sincronizarAgora().catch(() => undefined)
                  }
                >
                  {google.sincronizando
                    ? 'Sincronizando...'
                    : 'Sincronizar'}
                </button>

                <button
                  className="bt o"
                  disabled={google.sincronizando}
                  data-testid="google.reconectar"
                  onClick={() => setConfirmarReconexao(true)}
                >
                  Reconectar
                </button>

                <button
                  className="bt o"
                  data-testid="google.abrir-planilha"
                  disabled={!google.planilhaUrl}
                  onClick={() =>
                    window.open(
                      google.planilhaUrl,
                      '_blank',
                      'noopener,noreferrer'
                    )
                  }
                >
                  Abrir planilha
                </button>

                <button
                  className="bt mz-btn-danger-soft"
                  data-testid="google.desconectar"
                  disabled={google.sincronizando}
                  onClick={() => void desconectar()}
                >
                  Sair da conta
                </button>
              </>
            )}
          </div>

          <p className="helper">
            {google.email
              ? 'A planilha Google é o armazenamento permanente. Alterações offline são sincronizadas quando a conexão voltar. Reconectar substitui os dados locais pelos da planilha.'
              : 'Entre com uma conta Google para acessar e sincronizar seus dados.'}
          </p>
        </section>

        {/* BACKUP */}
        <section
          className="cd"
          aria-labelledby="backup-title"
        >
          <h2 id="backup-title">Backup local</h2>

          <p className="helper">
            Exporte uma cópia completa dos dados ou restaure um arquivo de backup.
          </p>

          <input
            ref={seletorBackup}
            className="avatar-file-input"
            type="file"
            accept=".json,application/json"
            aria-label="Escolher backup"
            onChange={(event) => void restaurarBackup(event)}
          />

          <div className="mz-settings-row-grid">
            <button
              className="bt o"
              type="button"
              onClick={() => void exportarBackup()}
            >
              Exportar backup
            </button>

            <button
              className="bt o"
              type="button"
              onClick={() => seletorBackup.current?.click()}
            >
              Restaurar
            </button>
          </div>

          <button
            className="bt mz-btn-danger-soft"
            type="button"
            onClick={() => setConfirmarLimpeza(true)}
          >
            Apagar dados locais
          </button>
        </section>
      </div>

      {/* CONFIRMAÇÕES */}
      {confirmarReconexao && (
        <ConfirmacaoAcao
          id="google-confirmar-reconexao"
          titulo="Baixar os dados da planilha?"
          mensagem="Os dados locais sincronizados deste aparelho serão substituídos pelos dados atuais da planilha. Alterações offline ainda não sincronizadas serão perdidas."
          confirmar="Baixar dados"
          onCancelar={() => setConfirmarReconexao(false)}
          onConfirmar={() => void reconectar()}
        />
      )}

      {backupPendente && (
        <ConfirmacaoAcao
          id="backup-confirmar-restauracao"
          titulo="Restaurar backup e substituir dados?"
          mensagem={`Este arquivo contém ${backupPendente.total} registros. Todos os dados locais atuais serão substituídos e não poderão ser recuperados por esta ação.`}
          confirmar="Restaurar backup"
          onCancelar={() => setBackupPendente(null)}
          onConfirmar={() => void confirmarRestauracao()}
        />
      )}

      {confirmarLimpeza && (
        <ConfirmacaoAcao
          id="dados-confirmar-limpeza"
          titulo="Apagar todos os dados locais?"
          mensagem="Esta ação remove permanentemente os dados deste aparelho. Exporte um backup antes de continuar."
          confirmar="Apagar dados"
          onCancelar={() => setConfirmarLimpeza(false)}
          onConfirmar={() => void limparDadosLocais()}
        />
      )}

      {/* MENSAGENS */}
      <MensagemModal
        tipo="sucesso"
        mensagem={!erro && !google.erro ? mensagem : ''}
        onFechar={() => setMensagem('')}
      />

      <MensagemModal
        tipo="erro"
        mensagem={
          erro ||
          (google.erro === erroGoogleFechado ? '' : google.erro)
        }
        onFechar={() => {
          setErro('')
          setErroGoogleFechado(google.erro)
        }}
      />
    </div>
  )
}