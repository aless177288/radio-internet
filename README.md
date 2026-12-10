# SitreRadio · Infraestructura

Base de la nueva versión del portal. React y Vite generan el frontend, Nginx lo sirve y redirige la API al backend Fastify. PostgreSQL 17 conserva los datos en un volumen de Compose. La primera migración registra la versión inicial del esquema. Los módulos del portal se incorporarán en etapas posteriores.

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

Abre [SitreRadio](http://localhost:3005). Si el puerto está ocupado, cambia `WEB_PORT` en `.env`.

## Comprobaciones

```sh
docker compose ps -a
curl -fsS http://localhost:3005/health/live
curl -fsS http://localhost:3005/health/ready
docker compose logs migrate api
```

`/health/live` comprueba el proceso Fastify. `/health/ready` confirma acceso a PostgreSQL y comprueba la versión esperada del esquema. El servicio `migrate` debe aparecer como finalizado con código 0. Compose ejecuta la migración antes de arrancar Fastify.

Solo Nginx publica un puerto en el host y, por defecto, escucha en la interfaz local. Fastify y PostgreSQL se comunican por la red de Compose.

## Detener y reiniciar

```sh
docker compose down
docker compose up --build --wait
```

El volumen de PostgreSQL se conserva con `docker compose down`. La opción `-v` eliminaría los datos. Las variables de inicialización de PostgreSQL se aplican cuando se crea un volumen vacío. Para cambiar la contraseña de una base existente, actualiza el rol de PostgreSQL y la configuración de la aplicación.

## Estructura

- `apps/web/` — React y Dockerfile del frontend.
- `apps/api/` — Fastify, conexión PostgreSQL, ejecutor de migraciones y Dockerfile del backend.
- `db/migrations/` — migraciones versionadas.
- `infra/nginx.conf` — configuración de Nginx para servir el frontend y encaminar la API.

Esta configuración es para el entorno local. La publicación en GHCR y la configuración de un servidor de producción quedan para la fase de despliegue.
