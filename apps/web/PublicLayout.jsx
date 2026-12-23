import React from 'react'

const links = [
  ['radio', 'Radio'],
  ['impresos', 'Impresos'],
  ['ciclismo', 'Ciclismo'],
  ['revista', 'Revista'],
]

export default function PublicLayout({ portal, section, children }) {
  return <div className="public-layout" data-section={section}>
    <a className="skip-link" href="#contenido">Ir al contenido</a>
    <div className="portal-header-wrap">
      <header className="portal-header container">
        <a href="/" className="portal-brand">
          <span className="portal-brand-mark" aria-hidden="true">
            {[9,17,23,14,8].map(height => <i key={height} style={{ height }} />)}
          </span>
          {portal.name}
        </a>
        <nav aria-label="Portal">
          {links.map(([key, label]) => <a key={key} href={'/' + key}
            aria-current={key === section ? 'page' : undefined}>{label}</a>)}
        </nav>
        <a className="portal-access" href="/admin">Acceso privado</a>
      </header>
    </div>
    <main className="public-content" id="contenido" tabIndex={-1}>{children}</main>
    <div className="portal-footer-wrap">
      <footer className="portal-footer container">
        <a href="/" className="portal-footer-brand">{portal.name}</a>
        <div className="portal-footer-links">
          {links.map(([key, label]) => <a key={key} href={'/' + key}>{label}</a>)}
          <a href="/admin">Administración</a>
        </div>
        {portal.contactEmail && <a className="portal-footer-contact" href={'mailto:' + encodeURIComponent(portal.contactEmail).replace('%40','@')}>Contacto del portal: {portal.contactEmail}</a>}
      </footer>
    </div>
  </div>
}
