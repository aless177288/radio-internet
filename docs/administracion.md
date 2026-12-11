# Manual de administración

## Acceso y cuentas

Entra en `/admin` con el correo de acceso y la contraseña elegidos al crear tu cuenta. En **Mi cuenta** puedes consultar ese correo y configurar la verificación en dos pasos desde una aplicación autenticadora. Al activarla, guarda los códigos de recuperación en un lugar seguro. Cada código se puede usar una vez.

**Olvidé mi contraseña** envía un enlace de uso único cuando el operador del sitio ha configurado SMTP. Solicitar otro enlace invalida el anterior. Restablecer la contraseña cierra las sesiones existentes. Si también habilitaste TOTP, conserva el autenticador o un código de recuperación.

| Rol inicial | Acceso |
| --- | --- |
| Superadministrador | Todos los módulos, configuración, usuarios, roles y auditoría. |
| Administrador | Consulta de usuarios. Asigna también los roles de módulo que correspondan a su trabajo. |
| Responsable de radio | Edición y publicación de radio, y lectura de sus estadísticas. |
| Responsable de impresos | Edición y publicación del catálogo y portafolio. |
| Organizador de ciclismo | Edición y publicación de paseos. |

El superadministrador puede crear cuentas en **Usuarios**, indicar el correo de acceso y establecer una contraseña inicial de al menos 12 caracteres. Después asigna uno o varios roles. En **Roles y permisos** puede revisar o ajustar permisos de roles. El sitio protege al último superadministrador activo.

Editar el correo de acceso o desactivar una cuenta revoca sus sesiones. El correo que figura en **Configuración → Correo de contacto público** aparece en el portal y se gestiona por separado. Los correos de impresos y ciclismo se configuran dentro de sus respectivos módulos. **Auditoría** muestra quién hizo cada cambio administrativo registrado y cuándo.

## Radio

1. Abre **Radio → Estación** y guarda el nombre, descripción y URL HTTPS del logotipo. En **Señal de radio** guarda el nombre del proveedor y su URL HTTPS de audio directo.
2. Crea locutores y programas. Cada programa puede tener un solo locutor. Publícalos cuando estén listos.
3. En **Horarios**, elige el día, las horas y el inicio de vigencia. El fin de vigencia excluye la fecha indicada. Para una emisión que pasa de medianoche, marca **Termina al día siguiente**.
4. Usa **Revisar** para crear una nueva versión de un horario o **Cerrar vigencia** para dejar de emitirlo a partir de una fecha. Usa **Excepciones** para cancelar o sustituir una ocurrencia, o para añadir un especial.
5. Comprueba la semana correspondiente en `/radio`. Si hay conflicto con otra emisión o una excepción existente, el panel indica la fecha que debes revisar.

**Estadísticas** indica el estado de la fuente, sus conexiones simultáneas y su pico cuando el proveedor entrega esos datos. Un cero representa el valor que reportó la fuente. «No disponible» indica que la aplicación carece de un dato verificable. La integración disponible usa la API de Icecast, con la configuración descrita en el [README](../README.md#módulo-de-radio).

El programa dedicado a la historia regional de Anáhuac se puede dar de alta con el título provisional que decida el equipo editorial y renombrar cuando se confirme.

## Impresos

1. En **Contacto directo**, introduce el nombre, la descripción y los canales públicos del negocio.
2. Revisa las categorías y servicios que se precargan como borradores. Puedes editar la descripción, el orden o la imagen.
3. Publica categoría y servicio para mostrar un servicio categorizado. Un servicio sin categoría puede publicarse por separado.
4. Crea proyectos en **Portafolio**. Adjunta y ordena las fotos, escribe una descripción alternativa para cada una y publica el proyecto.
5. Verifica el catálogo y los enlaces de correo y teléfono en `/impresos`.

Las imágenes admitidas son JPEG, PNG o WebP estático de hasta 8 MB y 20 megapíxeles. El servidor genera una copia WebP sin metadatos de origen. Ocultar contenido retira el acceso a sus fotos cuando ninguna otra publicación las utiliza.

## Ciclismo

1. En **Ciclismo → Nuevo paseo**, indica el título, la fecha y hora, el punto y dirección de reunión, y el nombre y contacto público del organizador.
2. Agrega destino, distancia y dificultad si están disponibles. Para mostrar el marcador escribe **latitud y longitud**. Puedes agregar un enlace HTTPS de ruta, un GPX o ambos.
3. Adjunta un cartel y fotos si corresponde. El GPX admite 1 MB, 10,000 puntos y 100 tramos. La descarga conserva el trazado y sus coordenadas.
4. Guarda y publica. Abre la ficha desde `/ciclismo` y revisa la fecha, la ubicación y el contacto.
5. Oculta un paseo para retirarlo de inmediato. Los paseos también desaparecen automáticamente de la vista pública cuando llega su hora de inicio. La opción **Eliminar** quita el registro del panel.

La fecha se interpreta en la zona horaria configurada para el portal. La participación se coordina directamente con el organizador mediante el correo o teléfono publicado.
