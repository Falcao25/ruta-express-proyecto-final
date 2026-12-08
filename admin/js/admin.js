import {
  initializeStorage,
  getTripOverview,
  getTrip,
  getReservations,
  getOccupiedSeats,
  getAvailability,
  getStatistics,
  getDashboardSummary,
  updateReservationStatus,
  subscribe,
} from "../../shared/storage.js";
import {
  el,
  money,
  formatDate,
  isUpcoming,
  badge,
  emptyState,
  definitionList,
  setMessage,
} from "../../shared/utils.js";
import { getUsuario, consultarSesion, cerrarSesion, irAlLogin, renovarActividad } from '../../shared/auth.js';
import { prepararGestionViajes, abrirFormularioViaje, puedeEditarViaje } from './viajes.js';
import { abrirCambioViaje, abrirPago, esAdministrador, mostrarCatalogo, prepararOperaciones } from './operaciones.js';

const $ = (selector) => document.querySelector(selector);
let detail = null;
let pendingAction = null;
let applying = false;
const detailDialog = $("#detail-dialog");
const actionDialog = $("#action-dialog");
const menu = $('#admin-menu');
const puedeCobrar = reserva => reserva.estado === 'confirmada' && !reserva.pagada && reserva.precio > 0;

function setMenu(open) {
  menu.setAttribute('aria-expanded', String(open));
  menu.textContent = open ? 'Cerrar menú' : 'Menú';
}

function safely(action) {
  return async (...args) => {
    try {
      return await action(...args);
    } catch (error) {
      setMessage($("#admin-notice"), error.message);
    }
  };
}
async function route() {
  const views = {
    dashboard: ['dashboard', 'dashboard', 'Inicio'],
    viajes: ['viajes', 'trips', 'Viajes'],
    reservas: ['reservas', 'reservations', 'Reservas'],
    clientes: ['catalogo', 'catalogo', 'Clientes'],
    ...(esAdministrador() ? {
      rutas: ['catalogo', 'catalogo', 'Rutas'],
      vehiculos: ['catalogo', 'catalogo', 'Vehículos'],
      reportes: ['reportes', 'reportes', 'Reportes'],
    } : {}),
  };
  const [hash, query] = location.hash.slice(1).split('?');
  const selected = Object.hasOwn(views, hash) ? hash : 'dashboard';
  const [view, title, label] = views[selected];
  const params = new URLSearchParams(query);
  if (view === 'reservas') {
    $('#reservation-filters').reset();
    const estado = params.get('estado');
    const pago = params.get('pago');
    if (['pendiente', 'confirmada', 'anulada'].includes(estado)) $('#reservation-status').value = estado;
    if (['pendiente', 'registrado'].includes(pago)) $('#reservation-payment').value = pago;
    renderReservations();
  }
  if (view === 'viajes') {
    $('#trip-filters').reset();
    const periodo = params.get('period');
    if (['all', 'cupos'].includes(periodo)) $('#trip-period').value = periodo;
    renderTrips();
  }
  for (const name of ['dashboard', 'viajes', 'reservas', 'catalogo', 'reportes'])
    $(`#${name}-view`).hidden = name !== view;
  document.querySelectorAll("[data-view]").forEach((link) => {
    if (link.dataset.view === selected)
      link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  $("#breadcrumb-current").textContent = label;
  $('#breadcrumb-group').textContent = $(`[data-view="${selected}"]`).closest('nav').getAttribute('aria-label');
  setMenu(false);
  const carga = view === 'catalogo' ? mostrarCatalogo(selected) : null;
  $(`#${title}-title`).focus();
  window.scrollTo({ top: 0, behavior: "instant" });
  await carga;
}
function table(headers, rows, caption) {
  return el(
    "div",
    {
      className: "table-wrap",
      role: "region",
      tabindex: "0",
      "aria-label": `${caption}. Desplaza horizontalmente si es necesario.`,
    },
    [
      el("table", {}, [
        el("caption", { className: "sr-only", text: caption }),
        el("thead", {}, [
          el(
            "tr",
            {},
            headers.map((header) => el("th", { scope: "col", text: header })),
          ),
        ]),
        el("tbody", {}, rows),
      ]),
    ],
  );
}
function cell(content, className) {
  return el("td", { className }, content);
}
function reservationActions(reservation, inDetail = false) {
  const buttons = [];
  const clasePrincipal = inDetail ? 'btn btn--primary' : 'btn btn--secondary';
  if (reservation.estado === "pendiente")
    buttons.push(
      el(
        "button",
        {
          type: "button",
          className: clasePrincipal,
          onclick: safely(() => askAction(reservation.id, "confirmada")),
        },
        "Confirmar",
      ),
    );
  if (esAdministrador() && puedeCobrar(reservation))
    buttons.push(el('button', { type: 'button', className: clasePrincipal, onclick: () => abrirPago(reservation) }, 'Registrar pago'));
  if (inDetail && reservation.estado !== "anulada" && (!reservation.pagada || esAdministrador()))
    buttons.push(
      el(
        "button",
        {
          type: "button",
          className: "btn btn--text",
          onclick: safely(() => askAction(reservation.id, "anulada")),
        },
        "Anular",
      ),
    );
  if (!inDetail) buttons.push(el('button', {
    type: 'button', className: 'btn btn--text',
    'aria-label': `Ver detalle de la reserva ${reservation.codigo}`,
    onclick: safely(() => openReservation(reservation.id)),
  }, 'Ver detalle'));
  return el("div", { className: "actions" }, buttons);
}
function renderReservationTable(reservations, queue = false) {
  if (!reservations.length)
    return emptyState(
      queue ? "Estás al día con las confirmaciones" : "No hay reservas para mostrar",
      queue ? "Las nuevas solicitudes aparecerán aquí." : "Cambia los filtros o usa Nueva reserva para crear una solicitud.",
    );
  const headers = queue
    ? ["Reserva", "Ruta y salida", "Solicitada", "Acciones"]
    : [
        "Reserva",
        "Ruta y salida",
        "Asiento y precio",
        "Estado",
        "Pago",
        "Acciones",
      ];
  return table(
    headers,
    reservations.map((reservation) => {
      const trip = getTrip(reservation.viajeId);
      const passenger = el("div", { className: "table-passenger" }, [
        el("strong", { text: `${reservation.pasajero.nombres} ${reservation.pasajero.apellidos}` }),
        el("span", { text: reservation.codigo || reservation.id }),
      ]);
      const salida = el('div', { className: 'table-passenger' }, [
        `${trip.origen} → ${trip.destino}`, el('span', { text: `${formatDate(trip.fecha)} · ${trip.horaSalida}` }),
      ]);
      return el("tr", {}, [
        cell(passenger),
        cell(salida),
        ...(queue ? [cell(`${formatDate(reservation.fechaReserva.slice(0, 10))} · ${reservation.fechaReserva.slice(11, 16)}`)] : [
          cell(el('div', { className: 'table-passenger' }, [
            reservation.asiento ? `Asiento ${reservation.asiento}` : 'Sin asiento', el('span', { text: money(reservation.precio) }),
          ])),
          cell(badge(reservation.estado)),
          cell(reservation.pagada ? 'Registrado' : puedeCobrar(reservation) ? 'Por cobrar' : 'Sin pago'),
        ]),
        cell(reservationActions(reservation)),
      ]);
    }),
    queue ? "Reservas pendientes por orden de solicitud" : "Reservas y acciones administrativas",
  );
}
function renderDashboard() {
  const stats = getStatistics();
  const reservations = getReservations();
  const definitions = [
    ["Por confirmar", stats.pendiente, "Reservas pendientes", "◷", '#reservas?estado=pendiente'],
    ...(esAdministrador() ? [['Por cobrar', reservations.filter(puedeCobrar).length, 'Reservas confirmadas pendientes de pago', '↗', '#reservas?pago=pendiente']] : []),
    ["Salidas con cupo", stats.viajes, "Próximos viajes disponibles", "▤", '#viajes?period=cupos'],
  ];
  $("#stats-grid").replaceChildren(
    ...definitions.map(statCard),
  );
  const salidas = getTripOverview().filter(isUpcoming)
    .sort((a, b) => `${a.fecha}${a.horaSalida}`.localeCompare(`${b.fecha}${b.horaSalida}`)).slice(0, 5);
  $("#dashboard-trips").replaceChildren(salidas.length
    ? table(['Ruta', 'Salida', 'Disponibles', 'Capacidad'], salidas.map(viaje => el('tr', {}, [
      cell(`${viaje.origen} → ${viaje.destino}`),
      cell(`${formatDate(viaje.fecha)} · ${viaje.horaSalida}`), cell(viaje.disponibles), cell(viaje.capacidad),
    ])), 'Próximas cinco salidas')
    : emptyState('Sin próximas salidas', 'Consulta los viajes registrados para ver su estado.'));
  const resumen = getDashboardSummary();
  if (resumen) {
    const { mes, flota, cobros, atencion } = resumen;
    const periodo = new Intl.DateTimeFormat('es-PE', { month: 'long', year: 'numeric' }).format(new Date(`${mes}-01T12:00:00`));
    $("#dashboard-operation-period").textContent = `Cobros y atención de ${periodo} · estado actual de la flota`;
    const segundos = atencion.promedioSegundos;
    const tiempo = segundos === null ? 'Sin datos' : segundos < 60
      ? `${segundos} s`
      : `${new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 }).format(segundos / 60)} min`;
    $("#dashboard-operation").replaceChildren(...[
      ['Vehículos operativos', flota.Operativo || 0, `${flota.Mantenimiento || 0} en mantenimiento · ${flota.Baja || 0} de baja`, '▣'],
      ['Cobros registrados', money(cobros.total), `${cobros.cantidad} pagos · ${money(cobros.enAnuladas)} en reservas anuladas`, '↗'],
      ['Tiempo medio de confirmación', tiempo, `${atencion.cantidad} ${atencion.cantidad === 1 ? 'confirmación con hora registrada' : 'confirmaciones con hora registrada'}`, '◷'],
    ].map(statCard));
  }
  $("#sidebar-count").textContent = String(stats.pendiente);
  $("#sidebar-count").hidden = stats.pendiente === 0;
  $("#sidebar-count").setAttribute('aria-label', `${stats.pendiente} pendientes`);
  $('#dashboard-reservation-summary').textContent =
    `${stats.total} en total · ${stats.confirmada} confirmadas · ${stats.anulada} anuladas`;
  $("#recent-reservations").replaceChildren(
    renderReservationTable(reservations.filter(reserva => reserva.estado === 'pendiente')
      .sort((a, b) => a.fechaReserva.localeCompare(b.fechaReserva)).slice(0, 5), true),
  );
}
function statCard([label, value, note, icon, href]) {
  return el(href ? 'a' : 'article', { className: `stat-card${href ? ' stat-card--link' : ''}`, href }, [
    el("div", { className: "stat-card__label" }, [
      label, el("span", { className: "stat-card__icon", "aria-hidden": "true", text: icon }),
    ]),
    el("strong", { text: value, "data-stat": label }),
    el("span", { className: "stat-card__note", text: note }),
  ]);
}
function renderTrips() {
  const values = Object.fromEntries(new FormData($("#trip-filters")));
  const query = values.query.trim().toLocaleLowerCase("es-PE");
  const ahora = new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 16);
  const salida = viaje => `${viaje.fecha}T${viaje.horaSalida}`;
  const trips = getTripOverview()
    .filter(
      (trip) =>
        (!values.fecha || trip.fecha === values.fecha) &&
        (values.period === "all" || salida(trip) >= ahora) &&
        (values.period !== "cupos" || (isUpcoming(trip) && trip.disponibles > 0)) &&
        (!values.estado || trip.estado === values.estado) &&
        `${trip.codigo || trip.id} ${trip.origen} ${trip.destino}`
          .toLocaleLowerCase("es-PE")
          .includes(query),
    )
    .sort((a, b) => {
      const salidaA = salida(a);
      const salidaB = salida(b);
      const aPasado = salidaA < ahora;
      const bPasado = salidaB < ahora;
      if (aPasado !== bPasado) return Number(aPasado) - Number(bPasado);
      return aPasado ? salidaB.localeCompare(salidaA) : salidaA.localeCompare(salidaB);
    });
  $("#trip-count").textContent =
    `${trips.length} ${trips.length === 1 ? "viaje encontrado" : "viajes encontrados"}`;
  if (!trips.length) {
    $("#trips-table").replaceChildren(
      emptyState(
        "No encontramos viajes",
        "Prueba otra ruta o fecha, o limpia los filtros.",
      ),
    );
    return;
  }
  $("#trips-table").replaceChildren(
    table(
      ["Ruta", "Salida", "Estado", "Ocupación", "Precio", "Acciones"],
      trips.map((trip) => {
        const occupied = trip.reservados;
        return el("tr", {}, [
          cell(el('div', { className: 'table-passenger' }, [
            el('strong', { text: `${trip.origen} → ${trip.destino}` }),
            el('span', { text: trip.codigo || trip.id }),
          ])),
          cell(`${formatDate(trip.fecha)} · ${trip.horaSalida}`),
          cell(trip.estado === 'En ejecucion' ? 'En ejecución' : trip.estado),
          cell(el('div', { className: 'table-passenger' }, [
            el('div', { className: 'occupation' }, [
              el("progress", {
                max: trip.capacidad,
                value: occupied,
                "aria-label": `${occupied} de ${trip.capacidad} asientos ocupados`,
              }),
              `${occupied} / ${trip.capacidad}`,
            ]),
            el('span', { text: trip.estado === 'Cancelado' ? 'Salida cancelada' : `${trip.disponibles} libres` }),
          ])),
          cell(money(trip.precio)),
          cell(el('button', {
            type: 'button', className: 'btn btn--secondary',
            'aria-label': `Ver detalle del viaje ${trip.codigo || trip.id}`,
            onclick: safely(() => openTrip(trip.id)),
          }, 'Ver detalle')),
        ]);
      }),
      "Gestión de viajes y disponibilidad de asientos",
    ),
  );
}
function renderReservations() {
  const values = Object.fromEntries(new FormData($("#reservation-filters")));
  const query = values.query.trim().toLocaleLowerCase("es-PE");
  const reservations = getReservations()
    .filter((reservation) => {
      const trip = getTrip(reservation.viajeId);
      return (
        (!values.estado || reservation.estado === values.estado) &&
        (values.pago !== 'pendiente' || puedeCobrar(reservation)) &&
        (values.pago !== 'registrado' || reservation.pagada) &&
        `${reservation.codigo} ${reservation.pasajero.nombres} ${reservation.pasajero.apellidos} ${reservation.pasajero.numeroDocumento} ${trip.origen} ${trip.destino}`
          .toLocaleLowerCase("es-PE")
          .includes(query)
      );
    })
    .sort((a, b) => values.estado === 'pendiente'
      ? a.fechaReserva.localeCompare(b.fechaReserva) : b.fechaReserva.localeCompare(a.fechaReserva));
  $("#reservation-count").textContent =
    `${reservations.length} ${reservations.length === 1 ? "reserva encontrada" : "reservas encontradas"}`;
  $("#reservations-table").replaceChildren(
    renderReservationTable(reservations),
  );
}
function renderTripDetail(id) {
  const trip = getTrip(id);
  if (!trip) {
    $("#detail-content").replaceChildren(
      emptyState("Viaje no disponible", "La información del servidor cambió."),
    );
    return;
  }
  const occupied = getOccupiedSeats(id);
  $("#detail-title").textContent = "Detalle del viaje";
  detailDialog.classList.add("detail-dialog--trip");
  const grid = el(
    "div",
    {
      className: "seat-grid",
      role: "group",
      "aria-label": "Ocupación del bus, solo lectura",
    },
    Array.from({ length: trip.capacidad }, (_, index) =>
      el(
        "button",
        {
          type: "button",
          className: "seat",
          disabled: occupied.has(index + 1),
          "aria-label": `Asiento ${index + 1}, ${occupied.has(index + 1) ? "ocupado" : "disponible"}, solo lectura`,
          tabindex: "-1",
        },
        index + 1,
      ),
    ),
  );
  $("#detail-content").replaceChildren(
    definitionList([
      ["Código", trip.codigo || trip.id],
      ["Ruta", `${trip.origen} → ${trip.destino}`],
      ["Salida", `${formatDate(trip.fecha)} · ${trip.horaSalida}`],
      ["Llegada", `${formatDate(trip.fechaLlegada)} · ${trip.horaLlegada}`],
      ...(trip.fechaRetorno ? [['Retorno', `${formatDate(trip.fechaRetorno.slice(0, 10))} · ${trip.fechaRetorno.slice(11)}`]] : []),
      ...(trip.itinerario ? [['Itinerario', trip.itinerario]] : []),
      ['Estado', trip.estado === 'En ejecucion' ? 'En ejecución' : trip.estado],
      ["Servicio", trip.servicio],
      ["Precio", money(trip.precio)],
      [
        "Ocupación",
        `${occupied.size} ocupados · ${getAvailability(id)} disponibles`,
      ],
    ]),
    el("p", {
      className: "small muted",
      text: "La ocupación incluye los asientos iniciales de demostración y las reservas pendientes o confirmadas.",
    }),
    el("div", { className: "seat-selector" }, [
      el("span", {
        className: "small muted",
        text: "Frente del bus · Conductor ↗",
      }),
      grid,
      el("div", { className: "seat-legend" }, [
        el("span", {}, [
          el("i", { className: "swatch", "aria-hidden": "true" }),
          "Disponible",
        ]),
        el("span", {}, [
          el("i", {
            className: "swatch swatch--occupied",
            "aria-hidden": "true",
          }),
          "Ocupado",
        ]),
      ]),
    ]),
  );
  const acciones = [];
  if (esAdministrador() && puedeEditarViaje(trip)) acciones.push(el('button', {
    type: 'button', className: 'btn btn--secondary', onclick: safely(() => abrirFormularioViaje(trip.id)),
  }, 'Editar viaje'));
  const estado = accionEstadoViaje(trip);
  if (estado) acciones.push(estado);
  $("#detail-actions").replaceChildren(...acciones);
}
function accionEstadoViaje(trip) {
  if (!esAdministrador() || !['Programado', 'En ejecucion'].includes(trip.estado)) return null;
  return el('button', { type: 'button', className: 'btn btn--secondary', onclick: () => abrirCambioViaje(trip) }, 'Cambiar estado');
}
function renderReservationDetail(id) {
  const reservation = getReservations().find((r) => r.id === id);
  detailDialog.classList.remove("detail-dialog--trip");
  if (!reservation) {
    $("#detail-content").replaceChildren(
      emptyState("Reserva no disponible", "La información del servidor cambió."),
    );
    $("#detail-actions").replaceChildren();
    return;
  }
  const trip = getTrip(reservation.viajeId);
  $("#detail-title").textContent = "Detalle de la reserva";
  $("#detail-content").replaceChildren(
    badge(reservation.estado),
    definitionList([
      ["Código", reservation.codigo],
      [
        "Pasajero",
        `${reservation.pasajero.nombres} ${reservation.pasajero.apellidos}`,
      ],
      [
        reservation.pasajero.tipoDocumento,
        reservation.pasajero.numeroDocumento,
      ],
      ["Celular", reservation.pasajero.telefono],
      ["Correo", reservation.pasajero.correo],
      ["Ruta", `${trip.origen} → ${trip.destino}`],
      ["Salida", `${formatDate(trip.fecha)} · ${trip.horaSalida}`],
      ["Asiento", reservation.asiento],
      ["Precio", money(reservation.precio)],
      ["Pago", reservation.pago
        ? `${money(reservation.pago.monto)} · ${reservation.pago.metodo} · ${formatDate(reservation.pago.fecha.slice(0, 10))} ${reservation.pago.fecha.slice(11, 16)}`
        : reservation.pagada ? 'Registrado' : 'Sin pago'],
      [
        "Registrada",
        new Intl.DateTimeFormat("es-PE", {
          dateStyle: "medium",
          timeStyle: "short",
        }).format(new Date(reservation.fechaReserva)),
      ],
    ]),
  );
  $("#detail-actions").replaceChildren(reservationActions(reservation, true));
}
function openTrip(id) {
  detail = { type: "trip", id };
  renderTripDetail(id);
  detailDialog.showModal();
}
function openReservation(id) {
  detail = { type: "reservation", id };
  renderReservationDetail(id);
  detailDialog.showModal();
}
function askAction(id, status) {
  const reservation = getReservations().find((r) => r.id === id);
  if (!reservation) throw new Error("La reserva ya no existe.");
  pendingAction = { id, status };
  const cancel = status === "anulada";
  $("#action-title").textContent = cancel
    ? "¿Anular esta reserva?"
    : "¿Confirmar esta reserva?";
  $("#action-description").textContent = cancel
    ? `La reserva se anulará y el asiento quedará libre. ${reservation.pagada ? 'El pago seguirá visible para gestionar una devolución.' : ''}`
    : "La reserva pasará a confirmada y conservará su asiento. Esta acción no registra un pago.";
  $("#action-summary").replaceChildren(
    definitionList([
      ["Código", reservation.codigo],
      [
        "Pasajero",
        `${reservation.pasajero.nombres} ${reservation.pasajero.apellidos}`,
      ],
      ["Asiento", reservation.asiento],
      ["Estado actual", badge(reservation.estado)],
    ]),
  );
  $("#apply-action").className =
    `btn ${cancel ? "btn--danger" : "btn--primary"}`;
  $("#apply-action").textContent = cancel
    ? "Sí, anular reserva"
    : "Sí, confirmar reserva";
  setMessage($("#action-error"), "");
  actionDialog.showModal();
}
async function applyAction() {
  if (applying || !pendingAction) return;
  applying = true;
  $("#apply-action").disabled = true;
  try {
    const { id, status } = pendingAction;
    const reservation = await updateReservationStatus(id, status);
    actionDialog.close();
    pendingAction = null;
    setMessage(
      $("#admin-notice"),
      `Reserva ${reservation.codigo} ${status}. ${status === "anulada" ? "El asiento fue liberado." : "El asiento se mantiene reservado."}`,
      "success",
    );
  } catch (error) {
    setMessage($("#action-error"), error.message);
  } finally {
    applying = false;
    $("#apply-action").disabled = false;
  }
}
function refresh() {
  renderDashboard();
  renderTrips();
  renderReservations();
  if (detail && detailDialog.open) {
    if (detail.type === "trip") renderTripDetail(detail.id);
    else renderReservationDetail(detail.id);
  }
}
try {
  await initializeStorage('admin');
  prepararOperaciones(table);
  document.querySelectorAll('[data-solo-admin]').forEach(elemento => { elemento.hidden = !esAdministrador(); });
  if (esAdministrador()) prepararGestionViajes((viaje, nuevo) => {
    if (nuevo) $('#trip-filters').reset();
    refresh();
    setMessage($('#admin-notice'), `Viaje ${viaje.codigo} ${nuevo ? 'creado' : 'actualizado'} correctamente.`, 'success');
  });
  const usuario = getUsuario();
  $('#session-username').textContent = usuario.username;
  $('#session-role').textContent = usuario.rol;
  document.querySelectorAll('.profile-avatar').forEach(avatar => {
    avatar.textContent = usuario.username.slice(0, 2).toUpperCase();
    avatar.setAttribute('aria-label', usuario.username);
  });
  $('#logout-button').addEventListener('click', async event => {
    event.currentTarget.disabled = true;
    try { await cerrarSesion(); }
    catch (error) { setMessage($('#admin-notice'), error.message); $('#logout-button').disabled = false; }
  });
  let ultimaActividad = 0;
  const registrarActividad = () => {
    if (Date.now() - ultimaActividad < 60000) return;
    ultimaActividad = Date.now();
    renovarActividad().catch(error => setMessage($('#admin-notice'), error.message));
  };
  window.addEventListener('pointerdown', registrarActividad);
  window.addEventListener('keydown', registrarActividad);
  window.addEventListener('pageshow', async event => {
    if (!event.persisted) return;
    $('.admin-layout').hidden = true;
    try {
      if (await consultarSesion()) $('.admin-layout').hidden = false;
      else irAlLogin();
    } catch { irAlLogin(); }
  });
  $("#header-date").textContent = new Intl.DateTimeFormat("es-PE", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date());
  refresh();
  safely(route)();
  window.addEventListener("hashchange", safely(route));
  subscribe(safely(refresh), error => setMessage($('#admin-notice'), error.message));
  menu.addEventListener('click', () => setMenu(menu.getAttribute('aria-expanded') !== 'true'));
  $('.admin-sidebar').addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
      setMenu(false);
      menu.focus();
    }
  });
  $('#admin-sidebar-content').addEventListener('click', event => {
    if (event.target.closest('[data-view]')?.hash === location.hash) {
      setMenu(false);
      $('.admin-main > section:not([hidden]) h1').focus();
    }
  });
  $('.skip-link').addEventListener('click', event => {
    event.preventDefault();
    $('#admin-main').focus();
  });
  $('#trip-date').addEventListener('input', event => {
    if (event.target.value) $('#trip-period').value = 'all';
  });
  for (const [id, render] of [
    ["trip-filters", renderTrips],
    ["reservation-filters", renderReservations],
  ]) {
    const form = $(`#${id}`);
    form.addEventListener("submit", (event) => event.preventDefault());
    form.addEventListener("input", safely(render));
    form.addEventListener("reset", () => requestAnimationFrame(safely(render)));
  }
  $("#close-detail").addEventListener("click", () => detailDialog.close());
  detailDialog.addEventListener("close", () => {
    detail = null;
  });
  $("#dismiss-action").addEventListener("click", () => {
    if (!applying) actionDialog.close();
  });
  actionDialog.addEventListener("cancel", (event) => {
    if (applying) event.preventDefault();
  });
  $("#apply-action").addEventListener("click", applyAction);
} catch (error) {
  setMessage($("#admin-notice"), error.message);
}
