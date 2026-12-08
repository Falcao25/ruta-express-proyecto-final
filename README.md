# Ruta Express

Sistema de Gestión de Viajes Terrestres para un proyecto universitario. Incluye búsqueda y reserva de asientos, administración de clientes, rutas, vehículos y viajes, registro de pagos y reportes.

El frontend usa **HTML, CSS y JavaScript puro**. El backend usa **PHP con PDO** y los datos se guardan en **MySQL o MariaDB**. No utiliza frameworks, Composer, npm ni librerías de componentes.

## Qué cambió

La rúbrica requiere una base de datos real, por eso MySQL reemplazó a localStorage. El diseño se mantiene y JavaScript sigue manejando la interacción. PHP recibe las solicitudes, valida y consulta o modifica la base de datos.

```text
Cliente / Administrador → JavaScript (fetch) → PHP → MySQL
```

Los arreglos en `shared/storage.js` son una copia temporal para dibujar la pantalla; no son persistencia. Al recargar se consulta nuevamente MySQL. Las reservas de la versión anterior con localStorage no se importan automáticamente ni se borran del navegador.

## Requisitos

- PHP 7.3 o superior con las extensiones `pdo_mysql` y `mbstring` (incluidas en XAMPP).
- MySQL o MariaDB iniciado.
- Navegador actual.

La versión con login se comprobó con PHP 8.4 y MySQL. No requiere Node.js para funcionar. No abras el proyecto con Live Server ni con doble clic: esos métodos no ejecutan PHP.

## Iniciar en Windows

1. Inicia **MySQL** desde el panel de XAMPP. Si ya tienes otro MySQL funcionando, puedes usarlo con sus propios datos de conexión.
2. Si la conexión no es la habitual de XAMPP (`127.0.0.1`, puerto `3306`, usuario `root`, contraseña vacía), copia `api/config.local.example.php` como **`api/config.local.php`** y completa los valores de tu servidor. No publiques ese archivo; está excluido de Git.
3. Abre una terminal de PowerShell en la carpeta del proyecto y ejecuta:

```powershell
.\iniciar.ps1
```

Si PowerShell bloquea los scripts, puedes iniciarlo en un proceso con permiso temporal:

```powershell
powershell -ExecutionPolicy Bypass -File .\iniciar.ps1
```

El script prepara las tablas, carga los viajes que faltan e inicia el servidor PHP. No elimina reservas. Cuando el proyecto está en OneDrive, copia los archivos de ejecución a `%LOCALAPPDATA%\RutaExpress\web`, porque algunas versiones antiguas de PHP no pueden leer correctamente las carpetas sincronizadas. Edita siempre la carpeta original y vuelve a ejecutar el script para actualizar la copia.

Si existe una instalación de PHP en `%LOCALAPPDATA%\RutaExpress\php`, el script la utiliza antes que el PHP de XAMPP. Esto permite usar un PHP compatible con MySQL 8 sin modificar XAMPP ni el PATH del equipo. Los paquetes de Windows están disponibles en la [descarga oficial de PHP](https://www.php.net/downloads.php?os=windows); esa instalación necesita las extensiones `pdo_mysql` y `mbstring` activadas en su `php.ini`.

Abre:

- Cliente: **http://127.0.0.1:8000/cliente/index.html**
- Administrador: **http://127.0.0.1:8000/admin/index.php**

También puedes entrar por `/cliente` o `/admin`: `router.php` agrega la barra final para que sus estilos y módulos carguen desde la carpeta correcta. Los archivos inexistentes responden con 404, sin devolver la página principal como si fuera CSS o JavaScript.

Mantén ambas pestañas abiertas. La información se consulta cada 5 segundos y al volver a una pestaña. Para detener PHP presiona **Ctrl+C** en la terminal. MySQL se detiene desde su propio panel o servicio.

El iniciador comprueba que el puerto 8000 esté libre y detiene su proceso PHP al cerrar la ejecución con Ctrl+C. Esto evita que quede una instancia anterior atendiendo las peticiones después de cambiar el proyecto.

### Alternativa con Apache de XAMPP

Puedes copiar la carpeta del proyecto a `C:\xampp\htdocs\ruta-express`, configurar la conexión y ejecutar desde esa carpeta:

```powershell
C:\xampp\php\php.exe database\instalar.php
```

Después inicia Apache y abre `http://localhost/ruta-express/cliente/index.html` y `http://localhost/ruta-express/admin/index.php`. Si Apache usa otro puerto, inclúyelo en la dirección.

## Login administrativo

El panel requiere iniciar sesión con una cuenta de la tabla `Usuarios`. El **Administrador** gestiona los viajes, los catálogos, las bajas de clientes, los pagos y los reportes. El **Asesor** consulta las salidas, registra y edita fichas de clientes, crea reservas, confirma reservas y anula las que no tienen pago registrado.

La primera vez que se ejecuta el instalador se crea el usuario **`admin`**, si todavía no existe. Su contraseña es aleatoria y se guarda, para que puedas consultarla, en:

```text
%LOCALAPPDATA%\RutaExpress\acceso-inicial.txt
```

Ese archivo queda fuera de la carpeta web. La contraseña se almacena como hash en MySQL; no se incorpora al código, no se guarda en localStorage ni se muestra en el formulario. El instalador no cambia la contraseña de una cuenta `admin` existente. No confundas estas credenciales con las de conexión a MySQL.

Entra por `/admin/` o `/admin/index.php`: si no hay sesión se mostrará el formulario de acceso. `admin/index.html` conserva un enlace de compatibilidad hacia la página PHP. El panel muestra el usuario conectado y tiene un botón **Cerrar sesión**.

Para crear una cuenta de asesor, ejecuta desde la carpeta del proyecto, con el mismo PHP y la misma base que usa la aplicación:

```powershell
php database/crear-asesor.php usuario_asesor
```

El comando muestra la contraseña inicial generada y guarda su hash en MySQL.

Se utilizan sesiones PHP con cookies HttpOnly y SameSite, renovación del identificador al ingresar, vencimiento por 30 minutos de inactividad y un token CSRF para las acciones administrativas. El listado de reservas y sus cambios de estado comprueban la sesión en el servidor. Una sesión eliminada o vencida deja de tener acceso aunque se intente llamar directamente a la API. Después de cinco intentos fallidos se aplica una pausa de un minuto para esa sesión; es una protección básica, no un límite global de intentos.

La búsqueda, la creación de reservas del cliente y su consulta por código más documento siguen siendo públicas. Referencias: [verificación de contraseñas de PHP](https://www.php.net/manual/en/function.password-verify.php) y [sesiones PHP](https://www.php.net/manual/en/book.session.php).

### Si falla la conexión

- **Puerto ocupado:** evita iniciar dos servidores MySQL en el mismo puerto. Usa el existente con sus credenciales o configura un puerto libre en MySQL y en `api/config.local.php`.
- **Access denied:** revisa usuario y contraseña en `config.local.php`.
- **Error de autenticación con MySQL 8 y PHP antiguo:** usa un PHP con soporte para ese servidor o MariaDB de XAMPP en otro puerto. No cambies las contraseñas ni la autenticación de otros proyectos para probar este.
- **Tabla inexistente:** ejecuta `php database/instalar.php` con la misma configuración del servidor web.
- **Archivo inexistente dentro de OneDrive:** utiliza `iniciar.ps1` o una carpeta fuera de OneDrive.
- **Puerto 8000 ocupado:** detén tu ejecución anterior o inicia manualmente `php -S 127.0.0.1:8002 router.php` desde una carpeta fuera de OneDrive y usa ese puerto.

## Organización

```text
api/
  config.php                 Valores de conexión por defecto
  config.local.example.php   Modelo para configurar tu servidor
  conexion.php               PDO, respuestas JSON y lectura de solicitudes
  funciones.php              Consultas de lectura y validación del pasajero
  viajes.php                 Lista de viajes y ocupación
  reservas.php               Lista administrativa de reservas
  consultar-reserva.php       Consulta con código y documento
  guardar-reserva.php         Creación de reserva
  estado-reserva.php          Confirmar o anular
  opciones-viajes.php         Rutas y vehículos del formulario administrativo
  guardar-viaje.php           Creación y edición de viajes con validaciones
  estado-viaje.php            Inicio, finalización y cancelación
  clientes.php                Fichas de clientes y pasajeros
  catalogo.php                Administración de rutas y vehículos
  pagos.php                   Registro de pagos de reservas confirmadas
  reportes.php                Consultas por período
  resumen.php                  Indicadores administrativos del dashboard
  autenticacion.php           Sesión, rol y comprobación del token CSRF
  sesion.php                  Estado de la sesión
  login.php / logout.php      Ingreso y cierre de sesión
database/
  esquema-original.sql       SQL proporcionado al inicio
  esquema.sql                Versión adaptada para la aplicación
  instalar.php               Crea campos faltantes y carga datos de prueba
  datos-demo.php             Cinco rutas y salidas durante 21 días
  admin-inicial.php           Creación de la cuenta administrativa inicial
  crear-asesor.php            Creación de cuentas de asesor por terminal
cliente/                     HTML, CSS y JavaScript de la web pública
admin/                       Panel protegido index.php y formulario login.php
  js/viajes.js                Formulario para agregar y editar viajes
  js/operaciones.js          Catálogo, reservas internas, pagos y reportes
shared/
  storage.js                 Comunicación con PHP y copia de datos en memoria
  auth.js                    Comunicación del login y sesión administrativa
  utils.js                   Formatos, DOM y validaciones de frontend
  css/                       Reset, tokens, layout, utilidades y componentes
assets/img/                  Recursos locales y créditos de imágenes
tests/                       Verificaciones de frontend y API
iniciar.ps1                  Inicio local para Windows
router.php                   Corrige las rutas de carpetas del servidor local
```

## Base de datos

Se conservan las siete tablas del SQL recibido: **Usuarios, Clientes, Vehiculos, Rutas, Viajes, Reservas y Pagos**.

Campos agregados para mantener el flujo existente:

| Tabla | Campos | Motivo |
| --- | --- | --- |
| Clientes | `apellidos`, `tipoDocumento`, `correo`, `activo` | Completar los datos del pasajero y conservar la ficha al darla de baja. |
| Rutas | `activa` | Controlar si aparece en el catálogo de programación y búsqueda. |
| Viajes | `codigo`, `fechaLlegada`, `fechaRetorno`, `itinerario`, `capacidadProgramada`, `servicio`, `precio`, `asientosIniciales` | Conservar la programación, la capacidad asignada, la tarifa y la ocupación inicial de demostración. |
| Reservas | `codigo`, `asiento`, `precio`, `fechaConfirmacion` | Consultar la reserva, conservar el asiento y el precio, y medir el tiempo hasta la primera confirmación. |

`cantidadAsientos` se conserva y se registra como **1** en este avance. Los identificadores son los enteros autoincrementales de MySQL; JavaScript los recibe como cadenas para mantener un formato uniforme en la interfaz.

El instalador también puede ejecutarse después de importar el esquema original: agrega solo los campos faltantes. Si la base original ya tiene reservas sin número de asiento o código, informa de ello; esos datos deben completarse manualmente, ya que no se puede deducir qué asiento se había reservado. No inventa asientos para datos históricos.

Hay un usuario `demo_local` con contraseña aleatoria guardada como hash para cumplir la relación de `Viajes.usuarioID`. La cuenta inicial de ingreso al panel es `admin`, creada por separado.

Los datos de ejemplo se generan para hoy y los próximos 20 días, con salidas a las 09:00 y 21:00. El instalador agrega fechas faltantes en rutas activas y vehículos operativos. Las fechas del sistema corresponden a **America/Lima**.

## Reglas de las reservas

- Una reserva nueva queda **Pendiente**.
- Una pendiente puede pasar a **Confirmada** o **Anulada**.
- Una confirmada puede anularse.
- Una anulada no puede reactivarse y libera el asiento.
- Pendientes y confirmadas ocupan asiento, además de la ocupación inicial ficticia del viaje.
- El precio se obtiene del viaje en PHP. Cambiarlo en la petición del navegador no altera el precio guardado.
- Se comprueba que el viaje esté programado, no haya salido y su vehículo esté operativo.
- Los clientes se reutilizan por documento. Una nueva reserva del mismo documento actualiza su ficha en `Clientes`; los datos personales mostrados en sus reservas provienen de esa ficha. El precio y el asiento pertenecen a cada reserva.
- PHP valida nuevamente DNI, CE, nombres, celular y correo, aunque JavaScript ya haya validado el formulario.

Para evitar dos reservas activas del mismo asiento, la creación usa una **transacción InnoDB** y bloquea el viaje con `SELECT ... FOR UPDATE` antes de comprobar y guardar. La anulación utiliza el mismo orden de bloqueo. Esto protege las operaciones realizadas mediante estos endpoints; editar directamente las tablas puede saltarse las reglas del sistema. Referencias: [transacciones con PDO](https://www.php.net/manual/en/pdo.transactions.php) y [lecturas con bloqueo de InnoDB](https://dev.mysql.com/doc/refman/8.4/en/innodb-locking-reads.html).

## Gestión de viajes

En **Administrador → Viajes** encontrarás **Nuevo viaje**. Abre **Ver detalle** para consultar la ocupación y acceder a **Editar viaje** o **Cambiar estado** cuando el viaje lo permita.

El formulario permite seleccionar una ruta activa, un vehículo operativo, horarios de salida y llegada, servicio y precio por asiento. El retorno y el itinerario se pueden detallar cuando corresponda. El bus queda asignado hasta el retorno, si se registra. Cada viaje conserva su capacidad programada.

Reglas:

- Debes iniciar sesión como administrador; PHP comprueba la sesión y el token CSRF.
- La salida debe ser futura y la llegada posterior a la salida. Los horarios son de Perú.
- El precio debe ser positivo, con hasta dos decimales. Solo se permiten los servicios Semi cama y Cama ejecutivo.
- El vehículo debe estar operativo y no tener otro viaje programado/en ejecución que se cruce con el horario indicado. La comprobación y el guardado bloquean el vehículo dentro de una transacción.
- Solo se editan viajes Programados que no hayan salido. El estado avanza de Programado a En ejecución y luego a Finalizado. Un viaje Programado o En ejecución también puede cancelarse. Al cancelar se anulan sus reservas activas y se conservan los pagos.
- Si el viaje tiene reservas pendientes o confirmadas, solo se puede cambiar el precio para nuevas reservas. Su ruta, bus, horarios y servicio quedan protegidos; el precio de las reservas anteriores se conserva.
- No se permite cambiar a un bus cuya capacidad deje fuera asientos ocupados iniciales.
- Cada consulta incluye una versión calculada de los datos. Si otra persona modifica el viaje mientras se edita, el guardado se rechaza y se pide reabrir el formulario. Si cambia mientras un cliente revisa una reserva, debe volver a buscar y revisar su salida antes de reservar.

Las rutas activas alimentan el buscador. Antes de dar de baja una ruta o retirar un bus, finaliza, cancela o reasigna sus viajes activos. Si una ruta ya tiene viajes, crea otra para un nuevo trayecto. Así se conserva el historial del anterior.

## Clientes, pagos y reportes

- **Clientes** permite buscar fichas por nombre, documento o contacto. Al dar de baja una ficha, se conservan sus reservas previas y la ficha deja de admitir nuevas.
- En **Reservas → Nueva reserva**, el personal elige una ficha activa, una salida y un asiento libre. En una reserva confirmada, el administrador puede registrar un pago por el importe completo, indicando método y fecha. Si la reserva se anula, el cobro aparece en el reporte para la gestión de la devolución.
- **Reportes** permite consultar viajes y ocupación por fecha de salida, reservas y pasajeros por fecha de registro y pagos por fecha de cobro.

## Manual de usuario

| Perfil | Tarea | Pasos |
| --- | --- | --- |
| Cliente | Reservar un asiento | En la web pública elige origen, destino y fecha. Selecciona una salida y un asiento, completa los datos del pasajero y guarda el código del boleto. |
| Cliente | Consultar o imprimir | En **Mis reservas**, escribe el código y el documento. Abre el boleto para imprimirlo y revisa el estado de la reserva y del pago. |
| Asesor | Registrar y confirmar reservas | Busca o crea la ficha en **Clientes**. En **Reservas → Nueva reserva**, elige ficha, salida y asiento. Usa **Confirmar** después de revisar la solicitud. |
| Administrador | Programar una salida | Registra el trayecto en **Rutas** y el bus en **Vehículos**. En **Viajes → Nuevo viaje**, asigna ambos y completa los horarios, servicio y tarifa. Si corresponde, registra retorno e itinerario. |
| Administrador | Cambiar el estado de un viaje | Abre **Viajes → Ver detalle → Cambiar estado**. Si cancelas la salida, revisa en **Reportes → Pagos** cuáles de sus reservas tenían cobros registrados. |
| Administrador | Registrar un cobro | Busca una reserva confirmada, pulsa **Registrar pago**, elige método y fecha y guarda el registro por el importe de la reserva. |
| Administrador | Consultar indicadores | En **Inicio**, atiende las reservas pendientes y revisa las salidas, los asientos disponibles, la flota, los cobros del mes y el tiempo medio de confirmación. En **Reportes**, selecciona el tipo y el período. |

### Seguimiento mensual

El panel calcula el **tiempo medio de confirmación** desde el registro de cada reserva hasta su primera confirmación, tomando las confirmaciones del mes en horario de Perú. Las reservas anteriores a la incorporación del indicador quedan fuera hasta que exista una confirmación registrada. También se muestra el número de confirmaciones incluidas.

La **ocupación por viaje** se calcula dividiendo los asientos ocupados entre la capacidad asignada. Las salidas de demostración incluyen asientos ocupados simulados. Para medir **satisfacción**, aplica una encuesta mensual con escala de 1 a 5 después de la atención. Guarda la fecha, el número de respuestas y el promedio para comparar períodos.

Para RF01, **Dar de baja** deshabilita nuevas reservas para la ficha y conserva sus reservas existentes. El administrador puede reactivarla. Este comportamiento permite mantener las relaciones históricas con viajes y pagos.

## Probar la demostración

1. Inicia MySQL y ejecuta `iniciar.ps1`.
2. Busca **Piura → Chiclayo para mañana** en cliente y selecciona una salida.
3. Elige un asiento disponible. Los ocupados están bloqueados.
4. Usa datos ficticios: DNI `12345678`, Juan Pérez, celular `987654321`, correo `juan@example.com`.
5. Revisa y confirma la reserva. Guarda el código mostrado en el boleto.
6. Recarga y entra a **Mis reservas**. Consulta con código y DNI. Prueba también un DNI incorrecto.
7. En administrador, inicia sesión, busca el código y confirma la reserva mediante el diálogo.
8. Comprueba que el cliente muestre Confirmada después de la actualización.
9. Anula la reserva. Comprueba el estado Anulada y vuelve a buscar el viaje: el asiento debe estar libre.
10. Para probar pagos, confirma una segunda reserva, usa **Registrar pago** y verifica el importe en **Reportes → Pagos**.

Prueba también origen y destino iguales, datos incompletos, rutas sin salidas, recarga, filtros administrativos e impresión del boleto. Los colores, dimensiones y radios se centralizan en `shared/css/tokens.css`; el espaciado continúa usando `gap` y `padding`.

## Pruebas opcionales

Con Node.js, solo como herramienta de pruebas:

```powershell
node --experimental-vm-modules tests/verify.mjs
node tests/api.mjs http://127.0.0.1:8000
node tests/viajes.mjs http://127.0.0.1:8000
node tests/operaciones.mjs http://127.0.0.1:8000
```

El primer comando comprueba validaciones y CSS sin conectarse a la base. El segundo requiere PHP y MySQL activos: crea reservas ficticias y las deja anuladas, por lo que conviene ejecutarlo sobre una base exclusiva de pruebas. Inicia sesión con el acceso inicial del archivo local o con `RUTA_TEST_USER` y `RUTA_TEST_PASSWORD` si se proporcionan como variables de entorno. Comprueba acceso sin sesión, login, token CSRF, cambios de estado y logout. Puede recibir una segunda dirección de servidor PHP conectado a esa misma base para probar concurrencia entre procesos.

`tests/viajes.mjs` debe ejecutarse sobre una base de pruebas: crea viajes ficticios que se conservan allí. Verifica alta, edición, errores de formulario, cruces de vehículo, cambios desactualizados, protección de viajes con reservas y conservación del precio reservado. Utiliza el acceso inicial del archivo local.

`tests/operaciones.mjs` también requiere una base exclusiva de pruebas. Usa `RUTA_TEST_USER`, `RUTA_TEST_PASSWORD`, `RUTA_TEST_ASESOR_USER` y `RUTA_TEST_ASESOR_PASSWORD`. Verifica los permisos, las bajas de catálogo, los cambios de estado, el registro de pagos y los cuatro reportes.

## Entorno de pruebas y restauración

Usa una base separada de la operación y ejecuta `database/instalar.php` con su configuración antes de iniciar el servidor. Verifica los enlaces de cliente y administrador, inicia sesión con ambos roles y prueba una reserva desde la búsqueda hasta el reporte de pagos.

Para respaldar una base y ensayar la recuperación, crea primero una base vacía con un nombre distinto. Guarda el archivo SQL fuera de la carpeta web. Usa las herramientas de la instalación MySQL o MariaDB y sustituye los valores de ejemplo por los del entorno de pruebas.

```powershell
mysqldump --host=127.0.0.1 --port=3306 --user=usuario --password --single-transaction --result-file=C:\respaldos\ruta_express.sql ruta_express
mysql --host=127.0.0.1 --port=3306 --user=usuario --password --default-character-set=utf8mb4 ruta_express_restaurada --execute="source C:/respaldos/ruta_express.sql"
```

Comprueba en la copia restaurada la cantidad de viajes, reservas y pagos, y verifica el código, asiento y monto de una reserva conocida. Para una puesta en marcha, el servidor de destino requiere un dominio, HTTPS y una política de respaldos periódicos. El servidor incorporado de PHP y la restricción de acceso a loopback de esta versión corresponden a la demostración local.

Las variables `RUTA_DB_HOST`, `RUTA_DB_PORT`, `RUTA_DB_NAME`, `RUTA_DB_USER` y `RUTA_DB_PASSWORD` permiten que las pruebas utilicen una configuración distinta sin editar archivos. No hay instalación de paquetes ni uso de Node como backend.

## Alcance y limitaciones

Es un avance universitario **local**, con autenticación para el panel administrativo. La API sigue restringiendo las solicitudes a la dirección local del equipo. El sistema no está preparado para publicarse en internet. La consulta pública solo devuelve una reserva cuando coinciden código y documento; el endpoint de viajes no expone pasajeros. No existe CORS abierto.

Los pagos se registran internamente. Las consultas SQL usan parámetros y el frontend inserta los datos de usuario como texto.

La base persiste al cerrar el navegador y no depende de un perfil. La actualización de las pantallas es periódica, no instantánea. Si MySQL o PHP se detienen, la aplicación muestra un error y no cambia a localStorage como respaldo silencioso.

Para etapas posteriores quedan la pasarela de pago, las confirmaciones automáticas, el GPS, la administración de cuentas desde el panel y el despliegue con acceso remoto.

Las imágenes se sirven localmente. Sus fuentes y licencias están en `assets/img/creditos.html`; el banner generado y su prompt están documentados en `assets/img/GENERACION.md`.
