# SitreRadio

Primera versión del portal público de radio por internet e impresos publicitarios. Usa React, Vite, Node.js y Fastify. Las cotizaciones se guardan en una base SQLite privada para esta versión de trabajo.

## Ejecutar

Con Node.js 24 o posterior:

```sh
npm ci
npm run build
npm start
```

El servidor usa el puerto 3000 por defecto. Variables opcionales:

| Variable | Uso |
| --- | --- |
| `STREAM_URL` | URL HTTPS pública del audio, sin credenciales. El reproductor indica cuando falta. |
| `PORT` | Puerto del servidor HTTP. |
| `QUOTATIONS_DB` | Ruta privada de la base de cotizaciones. Por defecto, `data/quotations.db`. |

El catálogo actual usa las categorías sugeridas en la especificación y se edita en `catalog.json`. Las fotografías son ilustrativas. El audio depende del proveedor de SitreRadio.

El alcance de esta versión incluye la portada, el control de reproducción y volumen, el catálogo y la recepción de solicitudes sin adjuntos. La programación, los locutores, las métricas del proveedor, el portafolio real, el panel privado, el correo, los adjuntos, ciclismo y la migración a PostgreSQL quedan pendientes. Antes de recibir solicitudes de clientes en producción, incorporar el aviso de privacidad y definir su conservación y gestión.
