import React, { useState } from 'react'
import { Status } from './panel-resource.jsx'

export default function ImagePicker({ request, endpoint, images, change, multiple, updateBusy, legend, altLabel }) {
  const [state,setState] = useState({})
  const limit = multiple ? 20 : 1

  async function upload(event) {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    if (file.size > 8 * 1024 * 1024) {
      setState({ error:'La imagen debe pesar como máximo 8 MB.' })
      return
    }
    updateBusy(true)
    setState({ busy:true })
    try {
      const params = new URLSearchParams({ filename:file.name })
      const result = await request(endpoint + '?' + params,{ method:'POST',file })
      change(multiple ? [...images,{ id:result.id,alt:'' }] : [{ id:result.id,alt:'' }])
      setState({})
    } catch (error) {
      setState({ error:error.message })
    } finally { updateBusy(false) }
  }

  function move(index, by) {
    const next = [...images]
    ;[next[index],next[index + by]] = [next[index + by],next[index]]
    change(next)
  }

  return <fieldset disabled={state.busy} className="media-image-editor">
    <legend>{legend}</legend>
    {(images.length < limit || !multiple) && <label>{images.length && !multiple ? 'Reemplazar imagen' : 'Subir imagen'}
      <input type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} />
    </label>}
    {state.busy && <p role="status">Cargando imagen…</p>}
    <Status state={state} />
    {images.map((image,index) => <div className="media-image-row" key={image.id}>
      <img src={`/api/v1/${endpoint}/${image.id}`} alt={image.alt || 'Vista previa'} />
      <div>
        <label>{multiple ? altLabel + ' ' + (index + 1) : altLabel}
          <input value={image.alt} maxLength="250" required onChange={event => change(images.map(item =>
            item.id === image.id ? { ...item,alt:event.target.value } : item))}
          />
        </label>
        <div className="row-actions">
          {multiple && <>
            <button className="secondary" type="button" disabled={index === 0}
              aria-label={'Subir foto ' + (index + 1) + ' de posición'} onClick={() => move(index,-1)}>↑</button>
            <button className="secondary" type="button" disabled={index === images.length - 1}
              aria-label={'Bajar foto ' + (index + 1) + ' de posición'} onClick={() => move(index,1)}>↓</button>
          </>}
          <button className="secondary" type="button" onClick={() => change(images.filter(item => item.id !== image.id))}>Quitar</button>
        </div>
      </div>
    </div>)}
  </fieldset>
}
