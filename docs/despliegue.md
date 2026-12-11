# Instalación, actualización y recuperación

## Imágenes de entrega

El flujo [Imágenes de SitreRadio](../.github/workflows/release.yml) ejecuta la compilación del frontend y valida el código de la API, las migraciones y las tres variantes de Compose. Después construye dos imágenes Linux amd64:

- `ghcr.io/aless177288/radio-internet-api`
- `ghcr.io/aless177288/radio-internet-web`

Una etiqueta Git como `v1.0.0` genera la versión `1.0.0`. Una ejecución manual de la rama o revisión elegida genera la etiqueta por revisión `sha-<SHA completo>`. Usa la misma etiqueta para ambas imágenes y confirma que las dos existan en GHCR antes de desplegar. Para paquetes privados, el servidor debe iniciar sesión en GHCR con una credencial de solo lectura de paquetes. La prueba integral se reproduce con los pasos del [README](../README.md#pruebas-de-integración).

## Instalación en el servidor

Necesitas Docker, Docker Compose v2 con soporte para `!reset` y un proxy HTTPS. Descarga los archivos de Compose del mismo commit que vas a desplegar. El servidor obtiene las imágenes desde GHCR.

1. Copia `.env.production.example` a `.env.production` con permisos `600`. Define `APP_VERSION`, el origen público HTTPS, una contraseña de PostgreSQL y `AUTH_KEY` generada con `openssl rand -hex 32`. Guarda el secreto de autenticación en el gestor que uses para respaldos.
2. Selecciona la base. El Compose principal inicia PostgreSQL 17 en un volumen del proyecto. Si el servidor ya tiene PostgreSQL, evalúa su capacidad, el aislamiento y los respaldos antes de elegir. Para conectarte a una base existente, crea una base y un usuario dedicados capaces de aplicar las migraciones y añade `-f compose.postgres-externo.yaml` a los comandos de esta guía. Define `POSTGRES_EXTERNAL_HOST` y, si corresponde, `POSTGRES_EXTERNAL_PORT`. Esta variante omite el servicio `db` y exige TLS con certificado verificable. Usa el nombre DNS del certificado. Si requiere una CA privada, móntala en los contenedores `api` y `migrate` y define `NODE_EXTRA_CA_CERTS` con la ruta interna.
3. Configura el proxy HTTPS. Puedes adaptar [la plantilla de Nginx del host](../infra/nginx-host.conf.example). El frontend de Compose escucha en `127.0.0.1:3005` por defecto. Mantén los puertos de la API y PostgreSQL en su red privada.
4. Para que los límites de intentos distingan clientes detrás del proxy, configura la [plantilla de IP real](../infra/real-ip.conf.example) con la dirección exacta desde la que el contenedor recibe al proxy de confianza. Móntala como archivo de solo lectura en `/etc/nginx/sitreradio-real-ip/proxy.conf` del servicio `web` mediante un override local. El proxy del host debe reemplazar `X-Forwarded-For` con la IP verificada del cliente. Valida ambas configuraciones con `nginx -t` y confirma que la IP en los logs de Fastify corresponde al cliente esperado.

Usa el mismo nombre de proyecto durante toda la operación para conservar sus volúmenes. En la terminal:

```sh
sr() { docker compose -p sitreradio-prod --env-file .env.production -f compose.yaml -f compose.production.yaml "$@"; }
sr config --quiet
sr pull
sr up --no-build --wait
sr ps -a
```

El servicio `migrate` debe terminar con código 0, y la API debe estar en estado saludable. Comprueba `/health/live` y `/health/ready` desde la URL pública. Consulta `sr logs --tail=100 migrate api web` si falla el arranque.

En una base nueva, crea al primer superadministrador con [el comando de instalación](../README.md#crear-el-primer-superadministrador), sustituyendo `docker compose` por `sr`. Verifica el acceso desde el dominio HTTPS. Configura la señal real, SMTP, el mapa base cuando aplique y los contenidos desde el manual de [administración](administracion.md).

## Actualización y recuperación

1. Anota la etiqueta anterior y comprueba que dispones del respaldo de PostgreSQL, los medios y la `AUTH_KEY` correspondiente.
2. Cambia `APP_VERSION` a la etiqueta nueva y descarga ambas imágenes con `sr pull` mientras la versión anterior se mantiene disponible.
3. Detén la entrada pública con `sr stop web`. Toma el respaldo final y después detén la API con `sr stop api` antes de aplicar las migraciones.
4. Ejecuta `sr up --no-build --wait`. Revisa los logs de migración, `/health/ready`, el inicio de sesión y una muestra de contenido y archivos.
5. Si falla, conserva los logs y deja el portal en mantenimiento. Vuelve a la etiqueta anterior únicamente si se confirmó que el esquema está en la versión esperada por esa imagen. Si se aplicaron migraciones incompatibles, restaura el respaldo anterior en volúmenes nuevos con las imágenes correspondientes y valida el conjunto antes de cambiar el proxy.

### Respaldos

Con Nginx detenido, conserva el volcado y los medios como un par. El ejemplo guarda los archivos bajo tu carpeta de respaldos, que debe existir y estar fuera del repositorio:

```sh
(
  set -eu
  umask 077
  backup_dir=$(mktemp -d "$HOME/respaldos/sitreradio.XXXXXX")
  sr exec -T db sh -c 'pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
    --exclude-table-data=public.sessions --exclude-table-data=public.password_reset_tokens \
    --exclude-table-data=public.auth_rate_limits' > "$backup_dir/postgres.dump"
  sr exec -T api tar -czf - -C /var/lib/sitreradio/media . > "$backup_dir/medios.tar.gz"
  printf '%s\n' "$backup_dir"
)
```

Para PostgreSQL externo, toma el volcado desde un cliente PostgreSQL 17 con acceso autorizado a la base, usando TLS con verificación de identidad y las mismas exclusiones. Guarda una copia del par fuera del servidor, junto con la referencia a la etiqueta de las imágenes. Protege la `AUTH_KEY` original por separado.

Para probar la restauración con PostgreSQL de Compose, usa un proyecto nuevo. Define `APP_VERSION` con la etiqueta respaldada dentro del bloque, apunta el proxy HTTPS de prueba al puerto alternativo y pon la ruta de tu respaldo en el bloque. Si usas PostgreSQL externo, restaura primero en una base vacía distinta y configura el proyecto de prueba para usarla.

```sh
(
  set -eu
  export WEB_PORT=33005 APP_ORIGIN=https://restauracion.example.test APP_VERSION=ETIQUETA_RESPALDADA
  backup_dir=/ruta/al/respaldo
  restore() { docker compose -p sitreradio-restauracion --env-file .env.production -f compose.yaml -f compose.production.yaml "$@"; }
  restore pull
  restore up -d --wait db
  restore exec -T db sh -c 'pg_restore --exit-on-error --no-owner -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
    < "$backup_dir/postgres.dump"
  restore run --rm --no-deps -T --entrypoint tar api --no-same-owner -xzf - -C /var/lib/sitreradio/media \
    < "$backup_dir/medios.tar.gz"
  restore up --no-build --wait
)
```

Comprueba `/health/ready` a través del dominio de prueba. Inicia sesión y carga al menos una publicación y uno de sus archivos. Las sesiones y los enlaces de recuperación activos quedan fuera del respaldo. Los operadores deberán volver a iniciar sesión después de una restauración.
