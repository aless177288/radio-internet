# Entrega técnica

## Componentes y datos

| Ruta | Responsabilidad |
| --- | --- |
| `apps/web` | Portal público React y panel privado. |
| `apps/api` | API Fastify, autenticación, permisos, reglas de publicación, streaming, medios y GPX. |
| `db/migrations` | Esquema PostgreSQL con migraciones versionadas y datos iniciales mínimos. |
| `infra` | Proxy Nginx interno y ejemplos de conexión al proxy HTTPS del host. |
| `tests/portal` | Prueba integral con Chromium, PostgreSQL 17, SMTP y audio HTTPS de prueba. |
| `compose.yaml` | Desarrollo y prueba local. |
| `compose.production.yaml` | Arranque con imágenes versionadas de GHCR. |
| `compose.postgres-externo.yaml` | Conexión TLS a una base PostgreSQL existente. |

Nginx sirve el portal y envía `/api/v1` a Fastify en el mismo origen. El backend controla la sesión, los permisos y la visibilidad de publicaciones y medios. PostgreSQL conserva datos y metadatos. El volumen multimedia guarda las imágenes y los GPX. El navegador reproduce la señal del proveedor y la API consulta métricas cuando está configurado un proveedor compatible con Icecast.

### Datos persistentes

- Acceso y operación: usuarios, roles, permisos, sesiones, TOTP, recuperación, auditoría y configuración.
- Radio: estación, señal, programas, locutores, horarios, excepciones y la última observación disponible de métricas.
- Impresos: contacto, categorías, servicios, proyectos y sus imágenes.
- Ciclismo: paseos y galería. Los listados, fichas y medios públicos se limitan a próximos paseos publicados.
- Medios: referencias, tipo, tamaño, hash, visibilidad y datos del trazado cuando corresponda. Los binarios se guardan fuera de la base.

## Verificación de entrega

La prueba integral incluye navegación, acceso privado, separaciones de permisos, publicación y visibilidad de los tres módulos, reproducción de audio de prueba, horarios que cruzan medianoche, mapas y GPX. Reinicia la base y la API para comprobar la persistencia. Restaura también un volcado PostgreSQL y el archivo multimedia por separado, y comprueba que se pueda volver a entrar y abrir contenido respaldado. Los pasos para repetirla están en el [README](../README.md#pruebas-de-integración).

Para la puesta en marcha queda validar en el hosting elegido el dominio y TLS, la capacidad de PostgreSQL, el respaldo del volumen, la señal real y su API de métricas, y SMTP cuando se utilice. El proveedor de mapa base permanece configurable. La administración puede completar el nombre definitivo del programa de historia regional y los datos reales de contacto y publicaciones.
