<?php
require_once dirname(__DIR__) . '/api/autenticacion.php';
protegerPaginaAdmin();
?>
<!doctype html>
<html lang="es-PE">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta
      name="description"
      content="Panel de gestión de viajes y reservas de Ruta Express. Demostración universitaria local."
    />
    <title>Administración · Ruta Express</title>
    <link rel="icon" href="../assets/img/favicon.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="../shared/css/reset.css" />
    <link rel="stylesheet" href="../shared/css/tokens.css" />
    <link rel="stylesheet" href="../shared/css/layout.css" />
    <link rel="stylesheet" href="../shared/css/utilities.css" />
    <link rel="stylesheet" href="../shared/css/components.css" />
    <link rel="stylesheet" href="css/tokens.css" />
    <link rel="stylesheet" href="css/admin.css" />
    <script type="module" src="js/admin.js"></script>
  </head>
  <body class="admin-page">
    <a class="skip-link btn btn--primary" href="#admin-main"
      >Saltar al contenido</a
    >
    <div class="admin-layout">
      <aside class="admin-sidebar" aria-label="Panel de administración">
        <div class="sidebar-top">
          <a href="#dashboard" class="brand">
            <span class="brand__mark" aria-hidden="true">r↗</span>
            <span>ruta<span class="brand__suffix">express</span>.</span>
          </a>
          <button id="admin-menu" class="btn btn--secondary" type="button" aria-expanded="false" aria-controls="admin-sidebar-content">Menú</button>
        </div>
        <div id="admin-sidebar-content" class="sidebar-content">
          <nav class="admin-nav" aria-label="Trabajo diario">
            <h2 class="sidebar-label">Trabajo diario</h2>
            <a href="#dashboard" data-view="dashboard" aria-current="page"><span aria-hidden="true">▦</span>Inicio</a>
            <a href="#reservas" data-view="reservas"><span aria-hidden="true">▧</span>Reservas<span class="nav-count" id="sidebar-count" hidden></span></a>
            <a href="#viajes" data-view="viajes"><span aria-hidden="true">▤</span>Viajes</a>
            <a href="#clientes" data-view="clientes"><span aria-hidden="true">♙</span>Clientes</a>
          </nav>
          <nav class="admin-nav" aria-label="Planificación" data-solo-admin hidden>
            <h2 class="sidebar-label">Planificación</h2>
            <a href="#rutas" data-view="rutas"><span aria-hidden="true">⇄</span>Rutas</a>
            <a href="#vehiculos" data-view="vehiculos"><span aria-hidden="true">▣</span>Vehículos</a>
          </nav>
          <nav class="admin-nav" aria-label="Seguimiento" data-solo-admin hidden>
            <h2 class="sidebar-label">Seguimiento</h2>
            <a href="#reportes" data-view="reportes"><span aria-hidden="true">▥</span>Reportes</a>
          </nav>
          <div class="sidebar-bottom">
            <div class="sidebar-profile">
              <span class="profile-avatar" aria-hidden="true">AD</span>
              <div class="flex-col">
                <strong id="session-username">Administrador</strong>
                <span id="session-role">Sesión administrativa</span>
              </div>
            </div>
            <a class="sidebar-public" href="../cliente/index.html">Web del cliente <span aria-hidden="true">↗</span></a>
            <button id="logout-button" class="btn btn--secondary full-width" type="button">Cerrar sesión</button>
          </div>
        </div>
      </aside>
      <div class="admin-workspace">
        <header class="admin-header">
          <div class="admin-breadcrumb">
            <span id="breadcrumb-group">Trabajo diario</span> <span aria-hidden="true">/</span><strong id="breadcrumb-current">Inicio</strong>
          </div>
          <div class="admin-header__right">
            <span id="header-date" class="small muted"></span
            ><span
              class="profile-avatar"
              aria-label="Usuario conectado"
              >AD</span
            >
          </div>
        </header>
        <main id="admin-main" class="admin-main" tabindex="-1">
          <div id="admin-notice" role="alert" hidden></div>
          <section id="dashboard-view" class="stack" aria-labelledby="dashboard-title">
            <div class="section-heading page-heading dashboard-heading">
              <div>
                <h1 id="dashboard-title" tabindex="-1">Inicio</h1>
                <p class="muted small">Revisa qué requiere atención y cuáles son las próximas salidas.</p>
              </div>
              <button id="dashboard-new-reservation" class="btn btn--primary" type="button">Nueva reserva</button>
            </div>
            <div id="stats-grid" class="stats-grid"></div>
            <div class="dashboard-columns">
              <section class="work-panel dashboard-panel" aria-labelledby="recent-title">
                <div class="section-heading">
                  <div>
                    <h2 id="recent-title">Reservas por confirmar</h2>
                    <p id="dashboard-reservation-summary" class="small muted"></p>
                  </div>
                  <a href="#reservas?estado=pendiente" class="btn btn--text">Ver pendientes ↗</a>
                </div>
                <div id="recent-reservations"></div>
              </section>
              <section class="work-panel dashboard-panel" aria-labelledby="dashboard-trips-title">
                <div class="section-heading">
                  <h2 id="dashboard-trips-title">Próximas salidas</h2>
                  <a href="#viajes?period=future" class="btn btn--text">Ver próximas salidas ↗</a>
                </div>
                <div id="dashboard-trips"></div>
              </section>
              <section class="work-panel dashboard-panel" aria-labelledby="dashboard-operation-title" data-solo-admin hidden>
                <div class="section-heading">
                  <div>
                    <h2 id="dashboard-operation-title">Flota, cobros y atención</h2>
                    <p id="dashboard-operation-period" class="small muted"></p>
                  </div>
                  <a href="#reportes" class="btn btn--text">Consultar reportes ↗</a>
                </div>
                <div id="dashboard-operation" class="stats-grid"></div>
              </section>
            </div>
          </section>
          <section
            id="viajes-view"
            class="stack"
            aria-labelledby="trips-title"
            hidden
          >
            <div class="section-heading page-heading">
              <div>
                <h1 id="trips-title" tabindex="-1">Viajes</h1>
                <p class="muted small">
                  Consulta las salidas, su estado y la ocupación de cada bus.
                </p>
              </div>
              <button id="new-trip" type="button" class="btn btn--primary" data-solo-admin hidden>+ Nuevo viaje</button>
            </div>
            <div class="work-panel list-panel">
              <form
                id="trip-filters"
                class="filter-bar"
                role="search"
                aria-label="Filtrar viajes"
              >
                <div class="field filter-bar__search">
                  <label for="trip-query">Buscar ruta o código</label
                  ><input
                    type="search"
                    id="trip-query"
                    name="query"
                    placeholder="Ej. Piura, Lima o V-…"
                    maxlength="80"
                  />
                </div>
                <div class="field">
                  <label for="trip-date">Fecha de salida</label
                  ><input type="date" id="trip-date" name="fecha" />
                </div>
                <div class="field">
                  <label for="trip-period">Período</label
                  ><select id="trip-period" name="period">
                    <option value="future">Próximas salidas</option>
                    <option value="cupos">Próximas con cupo</option>
                    <option value="all">Todas las fechas</option>
                  </select>
                </div>
                <div class="field"><label for="trip-status">Estado</label><select id="trip-status" name="estado">
                  <option value="">Todos los estados</option><option value="Programado">Programado</option>
                  <option value="En ejecucion">En ejecución</option><option value="Finalizado">Finalizado</option><option value="Cancelado">Cancelado</option>
                </select></div>
                <button class="btn btn--secondary" type="reset">
                  Limpiar filtros
                </button>
              </form>
              <p class="small muted" id="trip-count" role="status"></p>
              <div id="trips-table"></div>
              <nav id="trips-pages" class="list-pages" hidden></nav>
            </div>
          </section>
          <section
            id="reservas-view"
            class="stack"
            aria-labelledby="reservations-title"
            hidden
          >
            <div class="section-heading page-heading">
              <div>
                <h1 id="reservations-title" tabindex="-1">Reservas</h1>
                <p class="muted small">
                  Revisa solicitudes, confirma reservas y consulta el estado del pago.
                </p>
              </div>
              <button id="new-reservation" type="button" class="btn btn--primary">+ Nueva reserva</button>
            </div>
            <div class="work-panel list-panel">
              <form
                id="reservation-filters"
                class="filter-bar"
                role="search"
                aria-label="Filtrar reservas"
              >
                <div class="field filter-bar__search">
                  <label for="reservation-query">Buscar reserva</label
                  ><input
                    type="search"
                    id="reservation-query"
                    name="query"
                    placeholder="Código, pasajero, documento o ruta"
                    maxlength="80"
                  />
                </div>
                <div class="field">
                  <label for="reservation-status">Estado</label
                  ><select id="reservation-status" name="estado">
                    <option value="">Todos los estados</option>
                    <option value="pendiente">Pendiente</option>
                    <option value="confirmada">Confirmada</option>
                    <option value="anulada">Anulada</option>
                  </select>
                </div>
                <div class="field">
                  <label for="reservation-payment">Pago</label>
                  <select id="reservation-payment" name="pago">
                    <option value="">Todos</option>
                    <option value="pendiente">Por cobrar</option>
                    <option value="registrado">Registrado</option>
                  </select>
                </div>
                <button class="btn btn--secondary" type="reset">
                  Limpiar filtros
                </button>
              </form>
              <p id="reservation-count" class="small muted" role="status"></p>
              <div id="reservations-table"></div>
              <nav id="reservations-pages" class="list-pages" hidden></nav>
            </div>
          </section>
          <section id="catalogo-view" class="stack" aria-labelledby="catalogo-title" hidden>
            <div class="section-heading page-heading">
              <div>
                <h1 id="catalogo-title" tabindex="-1">Catálogo</h1>
                <p id="catalogo-descripcion" class="small muted"></p>
              </div>
              <button id="catalogo-new" class="btn btn--primary" type="button">Nuevo registro</button>
            </div>
            <div class="work-panel catalog-toolbar">
              <div class="field">
                <label id="catalogo-search-label" for="catalogo-search">Buscar</label>
                <input id="catalogo-search" type="search" maxlength="100" />
              </div>
              <p id="catalogo-count" class="small muted" role="status"></p>
            </div>
            <div id="catalogo-table"></div>
          </section>
          <section id="reportes-view" class="stack" aria-labelledby="reportes-title" hidden>
            <div class="section-heading page-heading">
              <div>
                <h1 id="reportes-title" tabindex="-1">Reportes</h1>
                <p class="small muted">Elige el reporte y el período que quieres revisar.</p>
              </div>
            </div>
            <form id="reportes-form" class="work-panel report-form">
              <fieldset class="report-types">
                <legend>Tipo de reporte</legend>
                <div class="report-types__choices">
                  <label><input type="radio" name="tipo" value="viajes" checked><span><strong>Viajes</strong><small>Ocupación por salida</small></span></label>
                  <label><input type="radio" name="tipo" value="reservas"><span><strong>Reservas</strong><small>Estado y asientos</small></span></label>
                  <label><input type="radio" name="tipo" value="pasajeros"><span><strong>Pasajeros</strong><small>Actividad por pasajero</small></span></label>
                  <label><input type="radio" name="tipo" value="pagos"><span><strong>Pagos</strong><small>Cobros y anulaciones</small></span></label>
                </div>
              </fieldset>
              <div class="filter-bar">
                <div class="field"><label for="reportes-desde">Desde</label><input id="reportes-desde" type="date" name="desde" required /></div>
                <div class="field"><label for="reportes-hasta">Hasta</label><input id="reportes-hasta" type="date" name="hasta" required /></div>
                <button class="btn btn--primary" type="submit">Generar reporte</button>
              </div>
            </form>
            <p id="reportes-error" role="alert" hidden></p>
            <p id="reportes-cambios" class="small muted" role="status" hidden>Genera el reporte de nuevo para aplicar los cambios.</p>
            <section id="reportes-resultado" class="work-panel report-result" aria-label="Resultado del reporte" hidden>
              <p id="reportes-periodo" class="small muted"></p>
              <p id="reportes-resumen" role="status"></p>
              <div id="reportes-table"></div>
            </section>
          </section>
        </main>
      </div>
    </div>
    <dialog id="trip-form-dialog" class="dialog trip-form-dialog" aria-labelledby="trip-form-title">
      <div class="dialog__body">
        <div class="dialog__header"><h2 id="trip-form-title">Programar un nuevo viaje</h2><button id="trip-close" class="btn btn--text" type="button" aria-label="Cerrar formulario de viaje">✕</button></div>
        <p class="muted small">Los horarios corresponden a Perú. El retorno se registra cuando el viaje es de ida y vuelta.</p>
        <p id="trip-protection-note" class="alert" hidden>Este viaje tiene reservas activas. Solo se puede cambiar el precio para nuevas reservas; las reservas existentes conservan su tarifa.</p>
        <div id="trip-form-error" role="alert" hidden></div>
        <form id="trip-form" class="stack" novalidate>
          <fieldset id="trip-fields" class="trip-form-fields">
            <legend class="sr-only">Datos del viaje</legend>
            <div class="field"><label for="trip-route">Ruta</label><select id="trip-route" name="rutaID" required aria-describedby="trip-route-error"><option value="">Selecciona una ruta</option></select><span id="trip-route-error" class="field-error"></span></div>
            <div class="field"><label for="trip-vehicle">Vehículo</label><select id="trip-vehicle" name="vehiculoID" required aria-describedby="trip-vehicle-error trip-capacity"><option value="">Selecciona un vehículo</option></select><span id="trip-vehicle-error" class="field-error"></span><span id="trip-capacity" class="small muted">La capacidad se toma del vehículo seleccionado.</span></div>
            <div class="form-row">
              <div class="field"><label for="trip-departure">Fecha y hora de salida</label><input id="trip-departure" name="fechaSalida" type="datetime-local" step="60" required aria-describedby="trip-departure-error"><span id="trip-departure-error" class="field-error"></span></div>
              <div class="field"><label for="trip-arrival">Llegada estimada</label><input id="trip-arrival" name="fechaLlegada" type="datetime-local" step="60" required aria-describedby="trip-arrival-error"><span id="trip-arrival-error" class="field-error"></span></div>
            </div>
            <div class="form-row">
              <div class="field"><label for="trip-service">Tipo de servicio</label><select id="trip-service" name="servicio" required aria-describedby="trip-service-error"><option value="Semi cama">Semi cama</option><option value="Cama ejecutivo">Cama ejecutivo</option></select><span id="trip-service-error" class="field-error"></span></div>
              <div class="field"><label for="trip-price">Precio por asiento (S/)</label><input id="trip-price" name="precio" type="number" min="0.01" max="999999.99" step="0.01" inputmode="decimal" placeholder="Ej. 65.00" required aria-describedby="trip-price-error"><span id="trip-price-error" class="field-error"></span></div>
            </div>
            <details id="trip-optional" class="trip-optional">
              <summary>Retorno e itinerario (opcionales)</summary>
              <div class="stack">
                <div class="field"><label for="trip-return">Retorno estimado</label><input id="trip-return" name="fechaRetorno" type="datetime-local" step="60" aria-describedby="trip-return-error"><span id="trip-return-error" class="field-error"></span></div>
                <div class="field"><label for="trip-itinerary">Itinerario</label><textarea id="trip-itinerary" name="itinerario" rows="3" maxlength="1000" aria-describedby="trip-itinerary-error"></textarea><span id="trip-itinerary-error" class="field-error"></span></div>
              </div>
            </details>
          </fieldset>
          <p class="muted small">El viaje se registra como Programado. El mismo bus no puede tener dos viajes con horarios superpuestos.</p>
          <div class="actions"><button id="trip-save" class="btn btn--primary" type="submit">Crear viaje</button><button id="trip-cancel" class="btn btn--secondary" type="button">Cancelar</button></div>
        </form>
      </div>
    </dialog>
    <dialog id="operacion-dialog" class="dialog" aria-labelledby="operacion-title">
      <div class="dialog__body">
        <div class="dialog__header"><h2 id="operacion-title">Operación</h2></div>
        <form id="operacion-form" class="stack">
          <fieldset id="operacion-fields" class="trip-form-fields"><legend class="sr-only">Datos de la operación</legend><div id="operacion-content" class="stack"></div></fieldset>
          <div id="operacion-error" role="alert" hidden></div>
          <div class="actions">
            <button id="operacion-submit" type="submit" class="btn btn--primary">Guardar</button>
            <button id="operacion-close" type="button" class="btn btn--secondary">Volver</button>
          </div>
        </form>
      </div>
    </dialog>
    <dialog id="detail-dialog" class="dialog" aria-labelledby="detail-title">
      <div class="dialog__body">
        <div class="dialog__header">
          <h2 id="detail-title">Detalle</h2>
          <button
            type="button"
            class="btn btn--text"
            id="close-detail"
            aria-label="Cerrar detalle"
          >
            ✕
          </button>
        </div>
        <div id="detail-content" class="stack"></div>
        <div id="detail-actions" class="actions"></div>
      </div>
    </dialog>
    <dialog id="action-dialog" class="dialog" aria-labelledby="action-title">
      <div class="dialog__body">
        <h2 id="action-title">Confirmar acción</h2>
        <p id="action-description" class="muted"></p>
        <div id="action-summary"></div>
        <div id="action-error" role="alert" hidden></div>
        <div class="actions">
          <button type="button" id="apply-action" class="btn btn--primary">
            Confirmar</button
          ><button
            type="button"
            id="dismiss-action"
            class="btn btn--secondary"
            autofocus
          >
            Volver
          </button>
        </div>
      </div>
    </dialog>
    <noscript
      ><p class="alert alert--error">
        Activa JavaScript para consultar y gestionar reservas.
      </p></noscript
    >
  </body>
</html>
