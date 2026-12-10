export async function api(path, { method = 'GET', data, file, csrfToken, signal } = {}) {
  const response = await fetch('/api/v1/' + path, {
    method, signal,
    headers: {
      ...(file && { 'Content-Type': 'application/octet-stream' }),
      ...(data !== undefined && { 'Content-Type': 'application/json' }),
      ...(csrfToken && { 'X-CSRF-Token': csrfToken }),
    },
    body: file || (data === undefined ? undefined : JSON.stringify(data)),
  })
  const result = response.status === 204 ? null : await response.json().catch(() => null)
  if (!response.ok) throw Object.assign(new Error(result?.message || 'El servicio no está disponible.'), { status: response.status })
  return result
}
