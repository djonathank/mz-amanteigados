import { CookiePile } from './pages/BrandArt'

export default function AppLoading() {
  return (
    <div className="mz-splash" role="status" aria-label="Carregando MZ Gestão">
      <div className="mz-splash-top">
        <span className="mz-splash-badge" aria-hidden="true">
          <img src="/assets/logoapp.jpeg" alt="" />
        </span>
        <strong className="mz-splash-brand">MZ</strong>
        <span className="mz-splash-sub">Gestão 2.0</span>
        <p className="mz-splash-company">MZ Bolachas da Maquiele</p>
        <p className="mz-splash-tagline">
          Sonhe • Produza<br />Venda • Cresça
        </p>
      </div>
      <div className="mz-splash-art">
        <CookiePile width={240} height={115} />
      </div>
      <div className="mz-splash-bottom">
        <div className="mz-spinner" aria-hidden="true" />
        <span>Carregando...</span>
      </div>
    </div>
  )
}
