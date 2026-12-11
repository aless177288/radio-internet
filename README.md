# SitreRadio

Portal de radio por internet con catálogo de impresos y próximos paseos de ciclismo. React y Vite generan el frontend, Nginx lo sirve y redirige la API al backend Fastify. PostgreSQL 17 y los archivos multimedia tienen volúmenes separados de Compose. El acceso privado está en `/admin`.

- [Manual de administración](docs/administracion.md)
- [Instalación, actualización y recuperación](docs/despliegue.md)
- [Arquitectura y verificación de entrega](docs/entrega.md)

## Arranque local

Se requieren Docker y Docker Compose v2. Desde la raíz del proyecto:

```sh
cp .env.example .env
```

Abre `.env` y asigna una contraseña local a `POSTGRES_PASSWORD`. Conserva el archivo en tu equipo. Después ejecuta:

```sh
docker compose config --quiet
docker compose up --build --wait
```

Abre [SitreRadio](http://localhost:3005). Si cambias el puerto, ajusta tanto `WEB_PORT` como `APP_ORIGIN` en `.env`. Usa la dirección configurada en `APP_ORIGIN` para iniciar sesión.

## Crear el primer superadministrador

Con los contenedores arriba, en Bash:

```sh
read -rsp 'Contraseña inicial (mínimo 12 caracteres): ' sitreradio_password; printf '\n'
printf '%s\n' "$sitreradio_password" | docker compose exec -T api node bootstrap-admin.mjs admin@ejemplo.com "Administrador"
unset sitreradio_password
```

Sustituye el correo y el nombre por los tuyos. El comando solo funciona antes de crear el primer usuario. Luego abre [Acceso privado](http://localhost:3005/admin). Desde esa pantalla puedes iniciar y cerrar sesión, activar TOTP por clave manual y guardar los códigos de recuperación. El panel muestra el correo que identifica tu cuenta. Los superadministradores pueden crear y editar usuarios, asignar roles, editar permisos, consultar auditoría y cambiar la identidad general, el contacto público y la zona horaria del portal. Los administradores pueden consultar usuarios. El correo de contacto público se configura por separado del correo de acceso.

## Configuración de acceso

- `APP_ORIGIN` debe coincidir con el origen en el navegador, incluidos esquema y puerto. En producción usa `APP_ENV=production` con un origen HTTPS. La cookie se marca `Secure` para toda configuración HTTPS.
- Guarda `AUTH_KEY` de forma segura junto con los respaldos protegidos. La clave cifra los secretos TOTP y protege los códigos de recuperación. Cambiarla invalida esos factores y requiere un procedimiento de recuperación previo.
- Para recuperar contraseñas por correo, configura `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM` y, si corresponde, `SMTP_USER` y `SMTP_PASSWORD`. Se usa TLS implícito en 465 y STARTTLS obligatorio en otros puertos.
- El usuario tiene una sesión de ocho horas. Las operaciones autenticadas de escritura requieren `Origin` y el encabezado `X-CSRF-Token` que devuelve `GET /api/v1/auth/session`.

### API de administración de acceso

El prefijo es `/api/v1/admin`. Para administrar cuentas usa `GET/POST /usuarios`, `PATCH /usuarios/:id` y `GET/PUT /usuarios/:id/roles`. El alta recibe `name`, `email` y `password`. La asignación de roles recibe `roleIds`. Las rutas de roles son `GET/POST /roles`, `PUT /roles/:id/permisos` con `permissions`, y `GET /permisos`. La auditoría se consulta en `GET /auditoria`. El rol Administrador puede leer usuarios. Las operaciones de gestión están reservadas a superadministradores.

## Módulo de radio

La portada y `/radio` muestran la estación, el reproductor, la programación semanal, los programas y los locutores publicados. En **Administración → Radio → Estación**, configura el nombre, la descripción, el logotipo y la URL directa del audio del proveedor actual. Usa una URL directa a un formato que pueda reproducir el navegador. El logotipo se configura mediante una URL HTTPS pública hasta incorporar el almacenamiento multimedia compartido.

Los editores pueden preparar programas y locutores antes de publicarlos. Un horario recurrente indica día local, intervalo y vigencia. El fin de vigencia excluye la fecha indicada. Para cambiar una recurrencia, crea una versión con una nueva fecha de inicio. Para cambiar una sola emisión, usa una excepción. Activa **Termina al día siguiente** cuando la hora de fin sea menor o igual a la de inicio y la emisión cruce medianoche. La duración debe ser inferior a 24 horas.

### Prueba con Icecast en tu red local

Con el portal en modo de desarrollo HTTP, en **Radio → Estación → Señal de radio** puedes guardar una dirección HTTP privada sin credenciales, como `http://192.168.100.50:8010/sitreradio.mp3`. Mantén Mixxx emitiendo y pulsa **Escuchar radio** en `http://localhost:3005/radio`. El navegador se conecta directamente a Icecast.

Para escuchar desde otro equipo, usa la dirección LAN de Icecast y una página del portal accesible desde ese equipo. Si deseas servir también el portal en la red local, configura `WEB_BIND_ADDRESS` con la IP LAN de Mint y autoriza el puerto del portal solo desde esa red. Para iniciar sesión desde un equipo remoto, `APP_ORIGIN` debe coincidir exactamente con la dirección del portal que abres en ese navegador.

Los despliegues HTTPS requieren una URL de audio HTTPS. El estado y las métricas Icecast siguen dependiendo de la API HTTPS de proveedor configurada.

### Estado y estadísticas

El reproductor funciona sin configurar estadísticas. Para una estación que use una API compatible con Icecast, configura estas variables de despliegue:

| Variable | Valor |
| --- | --- |
| `RADIO_ICECAST_STATUS_URL` | URL HTTPS verificada del JSON de estado del proveedor, normalmente `/status-json.xsl`. |
| `RADIO_ICECAST_STREAM_URL` | URL HTTPS exacta del audio público de esa estación. |
| `RADIO_ICECAST_MOUNT` | Punto de montaje que aparece en la URL de audio y en la fuente del proveedor. |

En el panel selecciona `Icecast` como proveedor. El estado se verifica únicamente cuando el servicio reporta la fuente configurada. El panel muestra conexiones simultáneas y pico cuando la API devuelve esos campos. Un cero reportado se muestra como cero. Las métricas ausentes figuran como «No disponible». Icecast no se usa para estimar oyentes únicos. Si el proveedor actual expone otra API, su integración requiere confirmar el contrato de esa API.

## Módulo de impresos

Abre `/impresos` para ver el catálogo, el portafolio y el contacto directo. En **Administración → Impresos**, personaliza el nombre y contacto del negocio, edita sus categorías y servicios, y crea proyectos con fotografías. La migración incluye los servicios de ejemplo aprobados como borradores. Publica la categoría y el servicio para que aparezcan en el catálogo. Un servicio sin categoría puede publicarse por sí solo.

Cada archivo admite JPEG, PNG o WebP estático, hasta 8 MB y 20 megapíxeles. Se valida el tipo real, se guarda una copia WebP optimizada sin metadatos de origen y se requiere texto alternativo al asociarla. Las imágenes del portafolio pueden reordenarse desde el editor. El servidor solo entrega imágenes al público mientras alguna referencia publicada las haga visibles. Las cargas sin referencia quedan privadas.

La base guarda los metadatos y el volumen `media_data` guarda los archivos. Para conservar un catálogo restaurable, respalda PostgreSQL y el volumen de imágenes en la misma operación. Conserva ambos volúmenes durante las actualizaciones.

## Módulo de ciclismo

En **Administración → Ciclismo**, crea un paseo con fecha y hora en la zona del portal, punto y dirección de reunión, y correo o teléfono del organizador. Puedes agregar coordenadas, destino, distancia, dificultad, enlace HTTPS a la ruta, archivo GPX, cartel y galería. El paseo se guarda como borrador hasta publicarlo. `/ciclismo` y las fichas públicas muestran únicamente paseos publicados con hora de inicio futura.

El GPX admite hasta 1 MB, 10,000 puntos y 100 tramos. Se valida el XML y se genera una descarga con los segmentos y coordenadas. Las fotografías y las rutas usan el volumen compartido de medios. Los enlaces a archivos de paseos ocultos, eliminados o cuya fecha ya pasó pierden el acceso público, salvo cuando el mismo archivo pertenece a otro paseo visible.

El mapa interactivo puede mostrar el punto de reunión y el trazado con los datos disponibles. Para añadir un mapa base, configura `CYCLING_TILE_URL` como plantilla pública HTTPS con `{z}`, `{x}` y `{y}`, y `CYCLING_TILE_ATTRIBUTION` con la atribución en texto requerida por el proveedor. El vínculo al servicio externo y los datos escritos del paseo siguen disponibles aunque las teselas no carguen.

## Comprobaciones

```sh
docker compose ps -a
curl -fsS http://localhost:3005/health/live
curl -fsS http://localhost:3005/health/ready
docker compose logs migrate api
```

`/health/live` comprueba el proceso Fastify. `/health/ready` confirma acceso a PostgreSQL y comprueba la versión esperada del esquema. El servicio `migrate` debe aparecer como finalizado con código 0. Compose ejecuta la migración antes de arrancar Fastify.

Solo Nginx publica un puerto en el host y, por defecto, escucha en la interfaz local. Fastify y PostgreSQL se comunican por la red de Compose. Si en producción se añade un proxy delante de Nginx, configura la IP real únicamente para las direcciones de proxies de confianza, para que el límite de intentos distinga clientes.

## Pruebas de integración

En Linux, con Node.js 24, Chromium, OpenSSL, tar y los clientes `pg_dump` y `pg_restore` de PostgreSQL 17:

```sh
npm ci --prefix apps/api
npm ci --prefix apps/web
npm run build --prefix apps/web
npm ci --prefix tests/portal
npm test --prefix tests/portal
```

Si las herramientas están en otra ubicación, indica sus rutas en `CHROMIUM_PATH`, `TEST_PG_DUMP` y `TEST_PG_RESTORE`. Las pruebas crean una base PostgreSQL temporal, levantan Fastify y sirven el frontend compilado con un proxy local para Chromium. El correo y la señal HTTPS provienen de servidores de prueba locales. El proceso elige puertos libres y elimina sus datos al terminar.

La suite cubre navegación y ancho móvil, inicio de sesión, permisos, protección CSRF, TOTP y recuperación, reproducción y estadísticas de radio, programación y excepciones, publicación e imágenes de impresos, GPX y caducidad de paseos. También verifica la persistencia tras reiniciar y restaura un volcado PostgreSQL y un archivo de medios en destinos separados. Las credenciales y datos de prueba son independientes de la instalación local de Compose.

## Respaldo y restauración local

Para tomar un respaldo consistente, pausa el acceso por Nginx mientras guardas la base y los medios. El siguiente bloque vuelve a arrancar Nginx incluso si falla un paso:

```sh
(
  set -eu
  umask 077
  backup_dir=$(mktemp -d ./sitreradio-respaldo.XXXXXX)
  trap 'docker compose start web' EXIT
  docker compose stop web
  docker compose exec -T db sh -c 'pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
    --exclude-table-data=public.sessions --exclude-table-data=public.password_reset_tokens \
    --exclude-table-data=public.auth_rate_limits' > "$backup_dir/postgres.dump"
  docker compose exec -T api tar -czf - -C /var/lib/sitreradio/media . > "$backup_dir/medios.tar.gz"
  printf '%s\n' "$backup_dir"
)
```

Conserva los archivos fuera del repositorio y protege también el `AUTH_KEY` original. El respaldo omite los datos de sesiones, tokens de recuperación y límites de intentos.

Restaura primero en un proyecto Compose nuevo, con volúmenes vacíos. Usa la misma versión del código y la misma `AUTH_KEY`. Sustituye `./sitreradio-respaldo.XXXXXX` por tu carpeta de respaldo:

```sh
(
  set -eu
  export WEB_PORT=33005 APP_ORIGIN=http://localhost:33005
  backup_dir=./sitreradio-respaldo.XXXXXX
  docker compose -p sitreradio-restauracion build migrate web
  docker compose -p sitreradio-restauracion up -d --wait db
  docker compose -p sitreradio-restauracion exec -T db sh -c \
    'pg_restore --exit-on-error --no-owner -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < "$backup_dir/postgres.dump"
  docker compose -p sitreradio-restauracion run --rm --no-deps -T --entrypoint tar api \
    --no-same-owner -xzf - -C /var/lib/sitreradio/media < "$backup_dir/medios.tar.gz"
  docker compose -p sitreradio-restauracion up --no-build --wait
)
```

En `http://localhost:33005/health/ready` confirma el esquema restaurado. Entra en `http://localhost:33005/admin` y comprueba al menos una publicación y uno de sus archivos antes de usar el respaldo para una recuperación.

## Detener y reiniciar

```sh
docker compose down
docker compose up --build --wait
```

Los volúmenes de PostgreSQL y de imágenes se conservan con `docker compose down`. La opción `-v` eliminaría los datos. Las variables de inicialización de PostgreSQL se aplican cuando se crea un volumen vacío. Para cambiar la contraseña de una base existente, actualiza el rol de PostgreSQL y la configuración de la aplicación.

## Estructura

- `apps/web/` — React y Dockerfile del frontend.
- `apps/api/` — Fastify, conexión PostgreSQL, ejecutor de migraciones y Dockerfile del backend.
- `db/migrations/` — migraciones versionadas.
- `infra/nginx.conf` — configuración de Nginx para servir el frontend y encaminar la API.
- `tests/portal/` — pruebas de integración con navegador y PostgreSQL.

Para producción, usa las imágenes de GHCR y los archivos [de despliegue](docs/despliegue.md).
