import React from 'react'

const links = [
  ['radio','Radio'], ['impresos','Impresos'], ['ciclismo','Ciclismo'],
]

export default function PublicLayout({ portal,section,children }) {
  return <div className="public-layout">
    <a className="skip-link" href="#contenido">Ir al contenido</a>
    <header className="portal-header">
      <a href="/" className="portal-brand">{portal.name}</a>
      <nav aria-label="Portal">
        {links.map(([key,label]) => <a key={key} href={'/' + key}
          aria-current={key === section ? 'page' : undefined}>{label}</a>)}
      </nav>
      <a className="portal-access" href="/admin">Acceso privado</a>
    </header>
    <main className="public-content" id="contenido" tabIndex={-1}>{children}</main>
    {portal.contactEmail && <footer className="portal-footer">
      <a href={'mailto:' + encodeURIComponent(portal.contactEmail).replace('%40','@')}>Contacto del portal: {portal.contactEmail}</a>
    </footer>}
  </div>
}
