# SitreRadio · Infraestructura

Base de la nueva versión del portal. React y Vite generan el frontend, Nginx lo sirve y redirige la API al backend Fastify. PostgreSQL 17 conserva los datos en un volumen de Compose. Las migraciones preparan el esquema inicial y las tablas de autenticación. El acceso privado está en `/admin`.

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

## Comprobaciones

```sh
docker compose ps -a
curl -fsS http://localhost:3005/health/live
curl -fsS http://localhost:3005/health/ready
docker compose logs migrate api
```

`/health/live` comprueba el proceso Fastify. `/health/ready` confirma acceso a PostgreSQL y comprueba la versión esperada del esquema. El servicio `migrate` debe aparecer como finalizado con código 0. Compose ejecuta la migración antes de arrancar Fastify.

Solo Nginx publica un puerto en el host y, por defecto, escucha en la interfaz local. Fastify y PostgreSQL se comunican por la red de Compose. Si en producción se añade un proxy delante de Nginx, configura la IP real únicamente para las direcciones de proxies de confianza, para que el límite de intentos distinga clientes.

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
