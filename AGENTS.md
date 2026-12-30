# Convenciones de Facturas Optimex

Aplica estas pautas en todo el repositorio. Antes de modificar un flujo, sigue un caso equivalente desde la página hasta el modelo. Conserva los nombres del dominio, escribe la interfaz y los comentarios en español y usa UTF-8.

## API

- Usa módulos ES con extensión .js en imports locales. En backend/models define cada entidad en PascalCase con db.define, DataTypes y la conexión compartida de config/db.js. Respeta nombres de tabla, columnas, precisión y opciones de Sequelize.
- En backend/controllers usa archivos como ordersController.js y funciones async con nombres descriptivos en español, por ejemplo obtenerRegistrosPorMes(req, res). Lee parámetros, consulta el modelo y devuelve JSON. Exporta los manejadores por nombre.
- En backend/routes crea un Router de Express por recurso, vincula cada método y ruta al controlador y exporta el router por defecto. Regístralo en backend/index.js bajo /api. Orders y MermCost comparten /api/orders. ConsumoMaterial usa /api/consumo-material.
- Comprueba el contrato de cada operación antes de editarla. Hay respuestas con registros y otras que devuelven el arreglo directamente. Conserva los parámetros ano y mes, los rangos de fechas y las reglas de agrupación.

## Interfaz

- Mantén React con Vite y componentes funcionales JSX en PascalCase con exportación por defecto. src/main.jsx inicia la aplicación. Registra las páginas Ink en src/App.jsx con lazy y Suspense bajo Layout. Actualiza también los NavLink en layouts/Layout.jsx y conserva Outlet.
- En paginas/Ink*.jsx maneja el estado con hooks, consulta con config/clienteAxios.jsx y usa rutas relativas al prefijo /api ya configurado. Reutiliza los manejadores de filtros y reinicia la página al cambiar la búsqueda o el período.
- Pasa datos y callbacks por props. Mantén las tablas en components/tables, las listas móviles en components/listas y los elementos comunes en components. Verifica que ambas vistas presenten los mismos resultados y controles.
- Usa Tailwind y los estilos compartidos de src/app.css y src/index.css. Conserva los estados de carga, error y consulta vacía, el foco visible y controles utilizables en móvil.
- Los documentos de @react-pdf/renderer van en components/pdf_components. Distingue los registros del período, los filtrados y la página visible. Conserva las fórmulas, el alcance de la descarga y los nombres de archivo al hacer cambios visuales.

## Acceso a Facturación

- La base local es ink_optical y el usuario local es root. Usa únicamente backend/.env para configurar el backend. El propietario crea sus bases de datos. No cambies la base ni las credenciales sin su indicación.

- Registra /api/usuarios en backend/index.js y protege los reportes con verificarSesion. En usuariosRoutes el inicio de sesión y la recuperación son públicos. El perfil, cierre de sesión y cambio de clave requieren sesión. Usa soloAdmin para administrar cuentas.
- Sigue el ejemplo de consumoMaterialRoutes.js y consumoMaterialController.js. Pasa la función directamente al router, por ejemplo router.post('/login', iniciarSesion). No agregues envoltorios como ejecutar. En cada controlador asíncrono usa try/catch, responde con res.json o res.status y coloca las exportaciones por nombre al final.
- Usuario usa la tabla usuarios_facturacion. Conserva bcrypt para las contraseñas y la cookie HttpOnly para la sesión. Nunca devuelvas el hash o la huella de sesión ni registres las credenciales.
- Desde backend ejecuta `node crearAdmin.js correo@empresa.com` en una consola interactiva para crear el primer administrador o finalizar su alta anterior pendiente. Solo el administrador crea las demás cuentas desde Usuarios. El panel pide nombre, correo y contraseña definitiva. La API asigna el rol usuario. Todas las cuentas entran directamente sin cambio obligatorio de contraseña.
- Usa clienteAxios con credenciales. El origen de FRONTEND_URL debe coincidir con el de la interfaz. En producción usa HTTPS y NODE_ENV=production. Para el frontend HTTPS en *.up.railway.app usa la cookie HttpOnly con Secure, SameSite=None y Partitioned. Conserva la validación de Origin en la API.

- El campo correo de Usuario corresponde a la columna usuario de usuarios_facturacion. Usa el correo en minúsculas para el acceso. Mantén el nombre del operador en los envíos sin publicar su correo.
- Para recuperar contraseñas usa SMTP_HOST, SMTP_PORT (465 con TLS o 587 con STARTTLS), SMTP_USER (buzón completo) y SMTP_PASS del entorno del backend. El archivo backend/.env está rastreado por Git. Mantén SMTP_PASS fuera del repositorio, en el entorno del proceso. No uses variables de Vite para las credenciales.
- FRONTEND_URL debe apuntar a la aplicación accesible por los empleados mediante HTTPS. localhost sirve para las pruebas en el mismo equipo. Los enlaces de recuperación vencen en 20 minutos y se invalidan al cambiar la contraseña o el estado de la cuenta.
- En Windows, desde backend, usa `npm run configurar-correo` y reinicia la API. La clave verificada se guarda cifrada para el usuario de Windows y se carga en SMTP_PASS si el proceso aún no tiene esa variable. El destinatario de los PDF se define con ENVIO_DESTINATARIO en backend/.env. Solo se pueden enviar reportes de envíos guardados al destinatario configurado.

## Verificación

Desde frontend ejecuta npm run dev para revisar la interfaz, npm run build y npm run lint para comprobar cambios. Prueba navegación, filtros, paginación, totales y descarga en las vistas afectadas. Desde backend usa npm run dev con una base de desarrollo configurada, teniendo en cuenta que el arranque ejecuta db.sync(). No publiques valores de .env ni modifiques manualmente node_modules. Revisa git status y el diff antes de entregar.
