import React, { useState } from 'react'
import { api } from './api.js'
import './panel.css'
import { Content, Status, useAction, useResource } from './panel-resource.jsx'
import RadioAdmin from './RadioAdmin.jsx'
import PrintingAdmin from './PrintingAdmin.jsx'
import CyclingAdmin from './CyclingAdmin.jsx'
import MagazineAdmin from './MagazineAdmin.jsx'
import StudioInbox from './StudioInbox.jsx'

const labels = {
  'users.read':'Consultar usuarios', 'users.manage':'Gestionar usuarios', 'roles.manage':'Gestionar roles',
  'settings.manage':'Editar configuración', 'audit.read':'Consultar auditoría',
  'radio.manage':'Gestionar radio', 'radio.metrics.read':'Consultar estadísticas de radio', 'radio.publish':'Publicar radio',
  'printing.manage':'Gestionar impresos', 'printing.publish':'Publicar impresos',
  'chat.read':'Leer mensajes de cabina',
  'magazine.manage':'Gestionar revista', 'magazine.publish':'Publicar revista',
  'cycling.manage':'Gestionar paseos', 'cycling.publish':'Publicar paseos',
}
const actions = {
  'magazine.article.created':'Boletín creado', 'magazine.article.updated':'Boletín actualizado',
  'magazine.article.publication':'Publicación de boletín actualizada', 'magazine.cover.updated':'Portada actualizada',
  'magazine.media.uploaded':'Imagen de la revista cargada', 'magazine.contribution.reviewed':'Aporte revisado',
  'auth.login':'Inicio de sesión', 'auth.logout':'Cierre de sesión', 'auth.password_reset':'Restablecimiento de contraseña',
  'auth.recovery_code.used':'Uso de código de recuperación', 'auth.totp.enabled':'TOTP activado',
  'auth.totp.disabled':'TOTP desactivado', 'users.bootstrap':'Alta del superadministrador',
  'users.created':'Usuario creado', 'users.updated':'Usuario actualizado', 'users.roles.updated':'Asignación de roles actualizada',
  'radio.station.updated':'Identidad de la estación actualizada', 'radio.stream.updated':'Señal actualizada',
  'radio.programas.created':'Programa creado', 'radio.programas.updated':'Programa actualizado',
  'radio.programas.publication':'Publicación de programa actualizada', 'radio.locutores.created':'Locutor creado',
  'radio.locutores.updated':'Locutor actualizado', 'radio.locutores.publication':'Publicación de locutor actualizada',
  'radio.media.uploaded':'Imagen de radio cargada',
  'radio.schedule.created':'Horario creado', 'radio.schedule.revised':'Horario revisado', 'radio.schedule.closed':'Vigencia cerrada',
  'radio.exception.created':'Excepción creada', 'radio.exception.updated':'Excepción actualizada', 'radio.exception.removed':'Excepción eliminada',
  'printing.contact.updated':'Contacto de impresos actualizado', 'printing.media.uploaded':'Imagen de impresos cargada',
  'printing.categorias.created':'Categoría creada', 'printing.categorias.updated':'Categoría actualizada',
  'printing.categorias.publication':'Publicación de categoría actualizada',
  'printing.servicios.created':'Servicio creado', 'printing.servicios.updated':'Servicio actualizado',
  'printing.servicios.publication':'Publicación de servicio actualizada',
  'printing.portafolio.created':'Proyecto creado', 'printing.portafolio.updated':'Proyecto actualizado',
  'printing.portafolio.publication':'Publicación de proyecto actualizada',
  'cycling.media.uploaded':'Archivo de ciclismo cargado',
  'cycling.event.created':'Paseo creado', 'cycling.event.updated':'Paseo actualizado',
  'cycling.event.publication':'Publicación de paseo actualizada', 'cycling.event.deleted':'Paseo eliminado',
  'roles.created':'Rol creado', 'roles.permissions.updated':'Permisos actualizados', 'settings.updated':'Configuración actualizada',
}
const pageSize = 25
const sections = [
  { id:'account', name:'Mi cuenta' }, { id:'radio', name:'Radio', grants:['radio.manage','radio.metrics.read'] }, { id:'printing', name:'Impresos', grant:'printing.manage' }, { id:'cycling', name:'Ciclismo', grant:'cycling.manage' }, { id:'users', name:'Usuarios', grant:'users.read' },
  { id:'chat', name:'Chat', grant:'chat.read' },
  { id:'magazine', name:'Revista', grant:'magazine.manage' },
  { id:'roles', name:'Roles y permisos', grant:'roles.manage' },
  { id:'audit', name:'Auditoría', grant:'audit.read' },
  { id:'settings', name:'Configuración', grant:'settings.manage' },
]

function Pager({ page, setPage, next }) {
  if (!page && !next) return null
  return <nav className="pager" aria-label="Paginación">
    <button type="button" disabled={!page} onClick={() => setPage(page - 1)}>Anterior</button>
    <span>Página {page + 1}</span>
    <button type="button" disabled={!next} onClick={() => setPage(page + 1)}>Siguiente</button>
  </nav>
}

function UserFields({ user }) {
  return <>
    <label>Nombre<input name="name" defaultValue={user?.name} maxLength="150" required /></label>
    <label>Correo de acceso<input name="email" type="email" defaultValue={user?.email} maxLength="254" required /></label>
    {user
      ? <label className="check"><input name="active" type="checkbox" defaultChecked={user.active} /> Cuenta activa</label>
      : <label>Contraseña inicial<input name="password" type="password" autoComplete="new-password" minLength="12" maxLength="128" required /></label>}
  </>
}

function UserForm({ user, request, done, refreshSession, currentUser }) {
  const [state, save] = useAction(done)
  function submit(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const data = Object.fromEntries(fields)
    if (user) data.active = fields.has('active')
    void save(async () => {
      await request('admin/usuarios' + (user ? '/' + user.id : ''), { method:user ? 'PATCH' : 'POST', data })
      if (user?.id === currentUser) await refreshSession()
    })
  }
  return <form className="panel-form" onSubmit={submit}>
    <UserFields user={user} />
    <button disabled={state.busy}>{user ? 'Guardar usuario' : 'Crear usuario'}</button>
    <Status state={state} />
  </form>
}

function AssignRoles({ user, request, refreshSession, currentUser }) {
  const loadRoles = React.useCallback(async (path, options) => {
    const roles = []
    while (true) {
      const batch = await request(path + '?limit=100&offset=' + roles.length, options)
      roles.push(...batch)
      if (batch.length < 100) return roles
    }
  }, [request])
  const roleList = useResource('admin/roles', loadRoles)
  const assigned = useResource('admin/usuarios/' + user.id + '/roles', request)
  const [state, save] = useAction()
  function submit(event) {
    event.preventDefault()
    const roleIds = new FormData(event.currentTarget).getAll('roles')
    void save(async () => {
      await request('admin/usuarios/' + user.id + '/roles', { method:'PUT', data:{ roleIds } })
      if (user.id === currentUser) await refreshSession()
    })
  }
  return <Content resource={roleList}>{roles => <Content resource={assigned}>{selected =>
    <form className="panel-form" onSubmit={submit}>
      <fieldset><legend>Roles asignados</legend>
        {roles.map(role => <label className="check" key={role.id}>
          <input type="checkbox" name="roles" value={role.id} defaultChecked={selected.some(item => item.id === role.id)} />
          {role.name}
        </label>)}
      </fieldset>
      <button disabled={state.busy}>Guardar roles</button>
      <Status state={state} />
    </form>
  }</Content>}</Content>
}

function Users({ request, session, refreshSession }) {
  const [page, setPage] = useState(0)
  const [version, setVersion] = useState(0)
  const [editor, setEditor] = useState(null)
  const users = useResource('admin/usuarios?limit=26&offset=' + page * pageSize, request, version)
  const canManage = session.permissions.includes('users.manage')
  const canAssign = session.permissions.includes('roles.manage')
  const refreshed = () => { setEditor(null); setVersion(i => i + 1) }
  if (editor) return <>
    <button className="secondary" onClick={() => setEditor(null)}>Volver a usuarios</button>
    <h1>{editor.user?.name || 'Nuevo usuario'}</h1>
    {editor.mode === 'roles'
      ? <AssignRoles user={editor.user} request={request} refreshSession={refreshSession} currentUser={session.user.id} />
      : <UserForm key={editor.user?.id || 'new'} user={editor.user} request={request} done={refreshed}
          refreshSession={refreshSession} currentUser={session.user.id} />}
  </>
  return <>
    <div className="panel-title"><h1>Usuarios</h1>
      {canManage && <button onClick={() => setEditor({ mode:'edit' })}>Nuevo usuario</button>}
    </div>
    <Content resource={users}>{rows => <>
      <div className="table-wrap"><table>
        <thead><tr><th>Nombre</th><th>Correo de acceso</th><th>Estado</th>
          {(canManage || canAssign) && <th>Acciones</th>}</tr></thead>
        <tbody>{rows.slice(0,pageSize).map(user => <tr key={user.id}>
          <th scope="row">{user.name}</th><td>{user.email}</td><td>{user.active ? 'Activo' : 'Inactivo'}</td>
          {(canManage || canAssign) && <td className="row-actions">
            {canManage && <button className="secondary" aria-label={'Editar ' + user.name} onClick={() => setEditor({ mode:'edit', user })}>Editar</button>}
            {canAssign && <button className="secondary" aria-label={'Roles de ' + user.name} onClick={() => setEditor({ mode:'roles', user })}>Roles</button>}
          </td>}
        </tr>)}</tbody>
      </table></div>
      {!rows.length && <p>No hay usuarios en esta página.</p>}
      <Pager page={page} setPage={setPage} next={rows.length > pageSize} />
    </>}</Content>
  </>
}

function RoleForm({ role, request, done, refreshSession }) {
  const permissions = useResource('admin/permisos', request)
  const [state, save] = useAction(done)
  function submit(event) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    void save(async () => {
      if (role) {
        await request('admin/roles/' + role.id + '/permisos', {
          method:'PUT', data:{ permissions:values.getAll('permissions') },
        })
        await refreshSession()
      } else {
        await request('admin/roles', { method:'POST', data:Object.fromEntries(values) })
      }
    })
  }
  return <form className="panel-form" onSubmit={submit}>
    {role ? <Content resource={permissions}>{items => <fieldset>
      <legend>Permisos de {role.name}</legend>
      {items.filter(item => item.assignable || role.code === 'superadmin').map(item =>
        <label key={item.code} className="check"><input type="checkbox" name="permissions" value={item.code}
          disabled={role.code === 'superadmin'} defaultChecked={role.code === 'superadmin' || role.permissions.includes(item.code)} />
          {labels[item.code] || item.code}
        </label>)}
      {role.code === 'superadmin' && <p>Este rol tiene todos los permisos.</p>}
      {role.code !== 'superadmin' && <button disabled={state.busy}>Guardar permisos</button>}
    </fieldset>}</Content> : <>
      <label>Nombre del rol<input name="name" maxLength="150" required /></label>
      <label>Código del rol<input name="code" pattern={'[a-z][a-z0-9_\\-]{1,39}'} maxLength="40"
        placeholder="editor" title="Usa de 2 a 40 caracteres, empezando por una letra minúscula." required /></label>
      <button disabled={state.busy}>Crear rol</button>
    </>}
    <Status state={state} />
  </form>
}

function Roles({ request, refreshSession }) {
  const [page, setPage] = useState(0)
  const [version, setVersion] = useState(0)
  const [editor, setEditor] = useState(null)
  const roles = useResource('admin/roles?limit=26&offset=' + page * pageSize, request, version)
  if (editor) return <>
    <button className="secondary" onClick={() => setEditor(null)}>Volver a roles</button>
    <h1>{editor.role?.name || 'Nuevo rol'}</h1>
    <RoleForm role={editor.role} request={request} refreshSession={refreshSession}
      done={() => { setEditor(null); setVersion(i => i + 1) }} />
  </>
  return <>
    <div className="panel-title"><h1>Roles y permisos</h1><button onClick={() => setEditor({})}>Nuevo rol</button></div>
    <Content resource={roles}>{rows => <>
      <div className="table-wrap"><table>
        <thead><tr><th>Rol</th><th>Permisos</th><th>Acciones</th></tr></thead>
        <tbody>{rows.slice(0,pageSize).map(role => <tr key={role.id}>
          <th scope="row">{role.name}</th><td>{role.code === 'superadmin' ? 'Todos' : role.permissions.map(code => labels[code] || code).join(', ') || 'Sin permisos'}</td>
          <td><button className="secondary" aria-label={'Permisos de ' + role.name}
            onClick={() => setEditor({ role })}>{role.code === 'superadmin' ? 'Ver permisos' : 'Editar permisos'}</button></td>
        </tr>)}</tbody>
      </table></div>
      {!rows.length && <p>No hay roles en esta página.</p>}
      <Pager page={page} setPage={setPage} next={rows.length > pageSize} />
    </>}</Content>
  </>
}

function Audit({ request, timezone }) {
  const [page, setPage] = useState(0)
  const entries = useResource('admin/auditoria?limit=26&offset=' + page * pageSize, request)
  const date = new Intl.DateTimeFormat('es-MX', { dateStyle:'medium', timeStyle:'short', timeZone:timezone })
  return <>
    <h1>Auditoría</h1>
    <Content resource={entries}>{rows => <>
      <div className="table-wrap"><table>
        <thead><tr><th>Fecha y hora</th><th>Usuario</th><th>Acción</th><th>Registro</th></tr></thead>
        <tbody>{rows.slice(0,pageSize).map(entry => <tr key={entry.id}>
          <td><time dateTime={entry.created_at}>{date.format(new Date(entry.created_at))}</time></td>
          <td>{entry.actor_name || 'Sistema'}</td>
          <td>{actions[entry.action] || entry.action}</td>
          <td>{entry.target_name || (entry.action === 'settings.updated' ? 'Portal' : '—')}</td>
        </tr>)}</tbody>
      </table></div>
      {!rows.length && <p>No hay eventos en esta página.</p>}
      <Pager page={page} setPage={setPage} next={rows.length > pageSize} />
    </>}</Content>
  </>
}

function Settings({ request, onSaved }) {
  const settings = useResource('admin/configuracion', request)
  const [state, save] = useAction()
  function submit(event) {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    void save(async () => { onSaved(await request('admin/configuracion', { method:'PUT', data })) })
  }
  return <>
    <h1>Configuración</h1>
    <Content resource={settings}>{current => <form className="panel-form" onSubmit={submit}>
      <label>Nombre del portal<input name="name" defaultValue={current.name} maxLength="120" required /></label>
      <label>Descripción<textarea name="description" defaultValue={current.description} maxLength="500" rows="3" /></label>
      <label>Correo de contacto público<input name="contactEmail" type="email" defaultValue={current.contactEmail} maxLength="254" /></label>
      <label>Zona horaria<input name="timezone" defaultValue={current.timezone} maxLength="80" required /></label>
      <button disabled={state.busy}>Guardar configuración</button>
      <Status state={state} />
    </form>}</Content>
  </>
}

export default function Panel({ session, refreshSession, logout, busy, children, portal, setPortal }) {
  const [section, setSection] = useState('account')
  const available = sections.filter(item => {
    const required = item.grants || (item.grant ? [item.grant] : [])
    return !required.length || required.some(grant => session.permissions.includes(grant))
  })
  const active = available.some(item => item.id === section) ? section : 'account'
  const request = React.useCallback(async (path, options) => {
    try {
      return await api(path, { ...options, csrfToken:session.csrfToken })
    } catch (error) {
      if (error.status === 401) await refreshSession()
      throw error
    }
  }, [session.csrfToken, refreshSession])
  return <div className="admin">
    <header className="admin-header">
      <a className="admin-brand" href="/">{portal.name}</a>
      <strong>Administración</strong>
      <button type="button" disabled={busy} className="secondary" onClick={logout}>Cerrar sesión</button>
    </header>
    <div className="admin-layout">
      <nav className="admin-nav" aria-label="Administración">
        {available.map(item => <button key={item.id} type="button"
          aria-current={active === item.id ? 'page' : undefined} onClick={() => setSection(item.id)}>{item.name}</button>)}
      </nav>
      <main className="admin-content">
        {active === 'account' && <>
          <h1>Mi cuenta</h1>
          <dl className="profile"><dt>Nombre</dt><dd>{session.user.name}</dd><dt>Correo de acceso</dt><dd>{session.user.email}</dd></dl>
          {children}
        </>}
        {active === 'radio' && <RadioAdmin request={request} permissions={session.permissions} />}
        {active === 'printing' && <PrintingAdmin request={request} permissions={session.permissions} />}
        {active === 'cycling' && <CyclingAdmin request={request} permissions={session.permissions} />}
        {active === 'chat' && <StudioInbox request={request} timezone={portal.timezone} />}
        {active === 'magazine' && <MagazineAdmin request={request} permissions={session.permissions} />}
        {active === 'users' && <Users request={request} session={session} refreshSession={refreshSession} />}
        {active === 'roles' && <Roles request={request} refreshSession={refreshSession} />}
        {active === 'audit' && <Audit request={request} timezone={portal.timezone} />}
        {active === 'settings' && <Settings request={request} onSaved={setPortal} />}
      </main>
    </div>
  </div>
}
