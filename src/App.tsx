import { BrowserRouter, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { lazy, Suspense, useEffect, useState } from 'react'
import { App as CapacitorApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { StatusBar, Style } from '@capacitor/status-bar'
import { DbProvider, useDb } from './data/DbContext'
import { GoogleSyncProvider, useGoogleSync } from './data/GoogleSyncContext'
import { lerConfig } from './data/repos'
import { subscribeDatabaseChanges } from './data/db'
import Inicio from './pages/Inicio'
import Mais from './pages/Mais'
import { Icon } from './pages/ui'
import Login from './pages/Login'
import MenuUsuario from './pages/MenuUsuario'
import AppLoading from './AppLoading'

const Comprovante = lazy(() => import('./pages/Comprovante'))
const Compra = lazy(() => import('./pages/Compra'))
const Custos = lazy(() => import('./pages/Custos'))
const Categorias = lazy(() => import('./pages/Categorias'))
const Insumos = lazy(() => import('./pages/Insumos'))
const KitSacola = lazy(() => import('./pages/KitSacola'))
const Precificacao = lazy(() => import('./pages/Precificacao'))
const Produtos = lazy(() => import('./pages/Produtos'))
const Receitas = lazy(() => import('./pages/Receitas'))
const Vender = lazy(() => import('./pages/Vender'))
const Relatorios = lazy(() => import('./pages/Relatorios'))
const Gestao = lazy(() => import('./pages/Gestao'))
const Producao = lazy(() => import('./pages/Producao'))
const MzIa = lazy(() => import('./pages/MzIa'))

const tabs = [
  ['/', 'Início', 'home'],
  ['/estoque', 'Estoque', 'stock'],
  ['/vender', 'Vendas', 'bag'],
  ['/financeiro', 'Financeiro', 'cost'],
  ['/mais', 'Mais', 'grid-2x2'],
] as const

const MAIS_ROUTES = [
  '/mais', '/menu', '/produtos', '/compra', '/custos', '/precificacao',
  '/planejamento', '/relatorios', '/clientes', '/fornecedores', '/encomendas',
  '/categorias', '/producao', '/receitas', '/ia',
]

function Navegacao() {
  const location = useLocation()
  const { pathname } = location
  const origem = (location.state as { from?: unknown } | null)?.from
  const menuVeioDaHome = pathname === '/menu' && origem === '/'

  useEffect(() => {
    if (!location.hash) return
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [location.hash, pathname])

  return (
    <nav className="nv" aria-label="Navegação principal">
      {tabs.map(([path, label, icon]) => {
        const vendaAtiva = path === '/vender' && (pathname === '/vender' || pathname.startsWith('/venda/'))
        const inicioAtivo = path === '/' && menuVeioDaHome
        const maisAtivo = path === '/mais' && MAIS_ROUTES.includes(pathname) && !menuVeioDaHome
        return (
          <NavLink
            key={path}
            to={path}
            end={path === '/'}
            className={({ isActive }) => (isActive || vendaAtiva || inicioAtivo || maisAtivo ? 'active' : undefined)}
            onClick={(event) => {
              if (path === '/mais' && pathname === '/mais') {
                event.preventDefault()
                window.scrollTo(0, 0)
              }
            }}
            data-testid={`nav.${label.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')}`}
          >
            <span className="nav-icon"><Icon name={icon} size={19} /></span>
            <span className="nav-label">{label}</span>
          </NavLink>
        )
      })}
    </nav>
  )
}

export default function App() {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return

    const configurarBarra = async () => {
      try {
        await StatusBar.setOverlaysWebView({ overlay: false })
        await StatusBar.setBackgroundColor({ color: '#3B1E0D' })
        await StatusBar.setStyle({ style: Style.Light })
      } catch (error) {
        console.error('Erro ao configurar a barra de status do Android:', error)
      }
    }

    void configurarBarra()
  }, [])

  return (
    <DbProvider>
      <GoogleSyncProvider>
        <BrowserRouter>
          <Rotas />
        </BrowserRouter>
      </GoogleSyncProvider>
    </DbProvider>
  )
}

function Rotas() {
  const location = useLocation()
  const db = useDb()
  const google = useGoogleSync()
  const [perfil, setPerfil] = useState<string | null>(null)
  const loginForcado = Boolean(
    location.state
      && typeof location.state === 'object'
      && 'login' in location.state
      && location.state.login === true,
  )

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return

    let ativo = true
    let removerListener: (() => void) | null = null
    void CapacitorApp.addListener('backButton', ({ canGoBack }) => {
      const indiceHistorico = window.history.state?.idx
      if (canGoBack || (typeof indiceHistorico === 'number' && indiceHistorico > 0)) {
        window.history.back()
        return
      }
      void CapacitorApp.exitApp().catch((error: unknown) => {
        console.error('Não foi possível fechar o aplicativo pelo botão Voltar.', error)
      })
    }).then((listener) => {
      if (ativo) removerListener = () => { void listener.remove() }
      else void listener.remove()
    }).catch((error: unknown) => {
      console.error('Não foi possível registrar o botão Voltar do Android.', error)
    })

    return () => {
      ativo = false
      removerListener?.()
    }
  }, [])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [location.pathname])

  useEffect(() => {
    let ativo = true
    const carregarPerfil = () => {
      void lerConfig(db).then((config) => {
        if (ativo) setPerfil(config.nome_usuario?.trim() ?? '')
      }).catch(() => {
        if (ativo) setPerfil('')
      })
    }
    carregarPerfil()
    const cancelar = subscribeDatabaseChanges(carregarPerfil)
    return () => {
      ativo = false
      cancelar()
    }
  }, [db])

  if (perfil === null || !google.autenticacaoPronta) return <AppLoading />
  const precisaConfigurarPerfil = !perfil || !google.email || loginForcado
  if (precisaConfigurarPerfil && location.pathname !== '/login' && location.pathname !== '/primeiro-acesso') {
    return <Navigate to="/login" replace />
  }
  if (!precisaConfigurarPerfil && location.pathname === '/login' && !loginForcado) {
    return <Navigate to="/" replace />
  }

  const isIa = location.pathname === '/ia'

  return (
    <div className={`phone${precisaConfigurarPerfil ? ' first-access-shell' : ''}${location.pathname === '/mais' ? ' more-shell' : ''}${isIa ? ' ia-shell' : ''}`}>
      <main>
        <Suspense fallback={<AppLoading />}>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/primeiro-acesso" element={<Navigate to="/login" replace />} />
            <Route path="/" element={<Inicio />} />
            <Route path="/ia" element={<MzIa />} />
            <Route path="/precificacao" element={<Precificacao />} />
            <Route path="/receitas" element={<Receitas />} />
            <Route path="/estoque" element={<Insumos />} />
            <Route path="/producao" element={<Producao />} />
            <Route path="/planejamento" element={<Compra />} />
            <Route path="/relatorios" element={<Relatorios />} />
            <Route path="/clientes" element={<Gestao tela="clientes" />} />
            <Route path="/fornecedores" element={<Gestao tela="fornecedores" />} />
            <Route path="/encomendas" element={<Gestao tela="encomendas" />} />
            <Route path="/financeiro" element={<Gestao tela="financeiro" />} />
            <Route path="/vender" element={<Vender />} />
            <Route path="/venda/:id" element={<Comprovante />} />
            <Route path="/mais" element={<Mais />} />
            <Route path="/menu" element={<MenuUsuario />} />
            <Route path="/produtos" element={<Produtos />} />
            <Route path="/kit-sacola" element={<KitSacola />} />
            <Route path="/compra" element={<Compra />} />
            <Route path="/custos" element={<Custos />} />
            <Route path="/categorias" element={<Categorias />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </main>
      {!precisaConfigurarPerfil && !isIa && <Navegacao />}
    </div>
  )
}
