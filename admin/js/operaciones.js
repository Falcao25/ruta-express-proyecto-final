import { getUsuario, pedirAdmin } from '../../shared/auth.js';
import { createStaffReservation, getAvailability, getOccupiedSeats, getTrips, refreshData, savePayment, updateTripStatus } from '../../shared/storage.js';
import { el, emptyState, formatDate, isUpcoming, money, setMessage, validatePassenger } from '../../shared/utils.js';

const $ = selector => document.querySelector(selector);
const dialog = $('#operacion-dialog');
const form = $('#operacion-form');
const notice = $('#admin-notice');
let guardar = null;
let guardando = false;
let secuencia = 0;
let tipoCatalogo = '';
let registros = [];
let generarTabla;

const tipos = {
  clientes: { titulo: 'Clientes y pasajeros', nuevo: 'Nuevo cliente', columnas: ['Pasajero', 'Documento', 'Celular', 'Correo', 'Estado'] },
  rutas: { titulo: 'Rutas y destinos', nuevo: 'Nueva ruta', columnas: ['Origen', 'Destino', 'Estado'] },
  vehiculos: { titulo: 'Vehículos', nuevo: 'Nuevo vehículo', columnas: ['Placa', 'Capacidad', 'Estado'] },
};
export const esAdministrador = () => getUsuario()?.rol === 'Administrador';
const fechaPeru = () => new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 16);
const estadoViaje = estado => estado === 'En ejecucion' ? 'En ejecución' : estado;
const option = (value, text = value) => el('option', { value, text });

function campo(nombre, etiqueta, atributos, valor = '', opciones) {
  const id = `operacion-${nombre}`;
  const control = opciones
    ? el('select', { id, name: nombre, ...atributos }, opciones)
    : el('input', { id, name: nombre, ...atributos });
  control.value = valor ?? '';
  return el('div', { className: 'field' }, [el('label', { for: id, text: etiqueta }), control]);
}

function abrirOperacion(titulo, contenido, ejecutar, accion = 'Guardar') {
  if (dialog.open) return;
  guardar = ejecutar;
  $('#operacion-title').textContent = titulo;
  $('#operacion-content').replaceChildren(...contenido);
  $('#operacion-submit').textContent = accion;
  setMessage($('#operacion-error'), '');
  dialog.showModal();
}

export function abrirPago(reserva) {
  abrirOperacion(`Registrar pago de ${reserva.codigo}`, [
    campo('monto', 'Monto (S/)', { type: 'number', required: true, readonly: true, step: '0.01' }, reserva.precio.toFixed(2)),
    campo('metodo', 'Método de pago', { required: true }, '', [option('', 'Selecciona un método'), ...['Efectivo', 'Tarjeta', 'Transferencia'].map(metodo => option(metodo))]),
    campo('fecha', 'Fecha y hora de pago (Perú)', { type: 'datetime-local', required: true, max: fechaPeru() }, fechaPeru()),
  ], async valores => {
    await savePayment({ id: reserva.id, ...valores });
    return `Pago de ${reserva.codigo} registrado.`;
  }, 'Registrar pago');
}

export function abrirCambioViaje(viaje) {
  const estados = viaje.estado === 'Programado' ? ['En ejecucion', 'Cancelado'] : ['Finalizado', 'Cancelado'];
  const aviso = el('p', { className: 'muted small', hidden: true, text: 'Se anularán las reservas del viaje. Los pagos seguirán visibles para que la agencia gestione las devoluciones.' });
  const estado = campo('estado', 'Nuevo estado', { required: true }, '', [
    option('', 'Selecciona un estado'), ...estados.map(valor => option(valor, estadoViaje(valor))),
  ]);
  estado.querySelector('select').addEventListener('change', event => { aviso.hidden = event.target.value !== 'Cancelado'; });
  abrirOperacion(`Cambiar estado de ${viaje.codigo || viaje.id}`, [estado, aviso], async valores => {
    const resultado = await updateTripStatus(viaje.id, valores.estado);
    const detalle = resultado.reservasAnuladas ? ` Se anularon ${resultado.reservasAnuladas} reservas.` : '';
    return `Viaje ${viaje.codigo || viaje.id} actualizado a ${estadoViaje(resultado.estado)}.${detalle}`;
  }, 'Cambiar estado');
}

async function abrirReserva() {
  const [{ clientes }] = await Promise.all([pedirAdmin('clientes.php'), refreshData()]);
  const activos = clientes.filter(cliente => Number(cliente.activo));
  const viajes = getTrips().filter(viaje => isUpcoming(viaje) && getAvailability(viaje.id) > 0);
  if (!activos.length) throw new Error('Registra un cliente activo en el módulo Clientes.');
  if (!viajes.length) throw new Error('No hay viajes disponibles con asientos libres.');
  const campoViaje = campo('viajeId', 'Salida', { required: true }, '', [
    option('', 'Selecciona una salida'), ...viajes.map(viaje => option(viaje.id,
      `${viaje.origen} → ${viaje.destino} · ${formatDate(viaje.fecha)} ${viaje.horaSalida} · ${money(viaje.precio)}`)),
  ]);
  const campoAsiento = campo('asiento', 'Asiento', { required: true, disabled: true }, '', [option('', 'Selecciona una salida primero')]);
  const asientos = campoAsiento.querySelector('select');
  campoViaje.querySelector('select').addEventListener('change', event => {
    const viaje = viajes.find(item => item.id === event.target.value);
    asientos.disabled = !viaje;
    const ocupados = getOccupiedSeats(viaje?.id);
    const disponibles = Array.from({ length: viaje?.capacidad || 0 }, (_, index) => index + 1).filter(asiento => !ocupados.has(asiento));
    asientos.replaceChildren(option('', 'Selecciona un asiento'), ...disponibles.map(asiento => option(String(asiento))));
  });
  abrirOperacion('Nueva reserva', [
    campo('clienteID', 'Cliente o pasajero', { required: true }, '', [
      option('', 'Selecciona una ficha'), ...activos.map(cliente => option(cliente.id, `${cliente.nombres} ${cliente.apellidos} · ${cliente.numeroDocumento}`)),
    ]),
    campoViaje, campoAsiento,
  ], async valores => {
    const viaje = viajes.find(item => item.id === valores.viajeId);
    const reserva = await createStaffReservation({ ...valores, asiento: Number(valores.asiento), version: viaje.version });
    return `Reserva ${reserva.codigo} registrada como pendiente.`;
  }, 'Crear reserva');
}

function celdas(tipo, fila) {
  if (tipo === 'clientes') return [
    `${fila.nombres} ${fila.apellidos}`, `${fila.tipoDocumento} ${fila.numeroDocumento}`, fila.telefono || '—', fila.correo || '—',
    Number(fila.activo) ? 'Activo' : 'De baja',
  ];
  if (tipo === 'rutas') return [fila.origen, fila.destino, Number(fila.activa) ? 'Activa' : 'De baja'];
  return [fila.placa, fila.capacidad, fila.estado];
}

function renderCatalogo() {
  const consulta = $('#catalogo-search').value.trim().toLocaleLowerCase('es-PE');
  const tipo = tipoCatalogo;
  const filas = registros.filter(fila => celdas(tipo, fila).join(' ').toLocaleLowerCase('es-PE').includes(consulta));
  $('#catalogo-count').textContent = `${filas.length} ${filas.length === 1 ? 'registro' : 'registros'}`;
  const resultado = filas.length ? generarTabla([...tipos[tipo].columnas, 'Acciones'], filas.map(fila => {
    const acciones = [el('button', { type: 'button', className: 'btn btn--secondary', onclick: () => editarRegistro(tipo, fila) }, 'Editar')];
    if (tipo !== 'vehiculos' && esAdministrador()) {
      const activo = Number(tipo === 'clientes' ? fila.activo : fila.activa);
      acciones.push(el('button', { type: 'button', className: 'btn btn--text', onclick: () => cambiarAlta(tipo, fila, !activo) },
        activo ? 'Dar de baja' : 'Reactivar'));
    }
    return el('tr', {}, [...celdas(tipo, fila).map(valor => el('td', {}, valor)), el('td', {}, el('div', { className: 'actions' }, acciones))]);
  }), tipos[tipo].titulo) : emptyState('No encontramos registros', 'Prueba otra búsqueda o agrega un registro.');
  $('#catalogo-table').replaceChildren(resultado);
}

export async function mostrarCatalogo(tipo) {
  const turno = ++secuencia;
  if (tipo !== tipoCatalogo) $('#catalogo-search').value = '';
  tipoCatalogo = tipo;
  registros = [];
  $('#catalogo-title').textContent = tipos[tipo].titulo;
  $('#catalogo-new').textContent = tipos[tipo].nuevo;
  $('#catalogo-count').textContent = 'Cargando…';
  $('#catalogo-table').replaceChildren();
  try {
    const respuesta = await pedirAdmin(tipo === 'clientes' ? 'clientes.php' : 'catalogo.php');
    if (turno !== secuencia) return;
    registros = respuesta[tipo];
    renderCatalogo();
  } catch (error) {
    if (turno === secuencia) {
      $('#catalogo-count').textContent = '';
      throw error;
    }
  }
}

function editarRegistro(tipo, fila = {}) {
  let campos;
  if (tipo === 'clientes') {
    campos = [
      campo('nombres', 'Nombres', { required: true, maxlength: 70 }, fila.nombres),
      campo('apellidos', 'Apellidos', { required: true, maxlength: 70 }, fila.apellidos),
      campo('tipoDocumento', 'Tipo de documento', { required: true }, fila.tipoDocumento || 'DNI', [option('DNI'), option('CE')]),
      campo('numeroDocumento', 'Número de documento', { required: true, maxlength: 12 }, fila.numeroDocumento),
      campo('telefono', 'Celular', { type: 'tel', required: true, maxlength: 9 }, fila.telefono),
      campo('correo', 'Correo', { type: 'email', required: true, maxlength: 120 }, fila.correo),
    ];
  } else if (tipo === 'rutas') {
    campos = [
      campo('origen', 'Origen', { required: true, maxlength: 100 }, fila.origen),
      campo('destino', 'Destino', { required: true, maxlength: 100 }, fila.destino),
    ];
  } else {
    campos = [
      campo('placa', 'Placa', { required: true, maxlength: 15 }, fila.placa),
      campo('capacidad', 'Capacidad', { type: 'number', required: true, min: '1', max: '150' }, fila.capacidad),
      campo('estado', 'Estado', { required: true }, fila.estado || 'Operativo', ['Operativo', 'Mantenimiento', 'Baja'].map(estado => option(estado))),
    ];
  }
  abrirOperacion(fila.id ? 'Editar registro' : tipos[tipo].nuevo, campos, async valores => {
    if (fila.id) valores.id = fila.id;
    if (tipo === 'clientes') {
      const errores = Object.values(validatePassenger(valores));
      if (errores.length) throw new Error(errores[0]);
      await pedirAdmin('clientes.php', valores);
    } else {
      if (tipo === 'rutas') valores.activa = fila.id ? Boolean(Number(fila.activa)) : true;
      await pedirAdmin('catalogo.php', { tipo, ...valores });
    }
    return fila.id ? 'Cambios guardados.' : 'Registro creado.';
  });
}

function cambiarAlta(tipo, fila, activar) {
  const titulo = activar ? 'Reactivar registro' : 'Dar de baja el registro';
  const objetivo = tipo === 'clientes' ? `${fila.nombres} ${fila.apellidos}` : `${fila.origen} → ${fila.destino}`;
  abrirOperacion(titulo, [el('p', { text: objetivo })], async () => {
    if (tipo === 'clientes') await pedirAdmin('clientes.php', { id: fila.id, activo: activar });
    else await pedirAdmin('catalogo.php', { tipo, id: fila.id, origen: fila.origen, destino: fila.destino, activa: activar });
    return activar ? 'Registro reactivado.' : 'Registro dado de baja.';
  }, activar ? 'Reactivar' : 'Dar de baja');
}

const reportes = {
  viajes: { columnas: ['Código', 'Ruta', 'Salida', 'Estado', 'Capacidad', 'Ocupados', 'Ocupación'], fecha: 'Fecha de salida',
    fila: fila => [fila.codigo, fila.ruta, fechaHora(fila.salida), estadoViaje(fila.estado), fila.capacidad, fila.ocupados,
      fila.capacidad ? `${Math.round(100 * fila.ocupados / fila.capacidad)} %` : '—'] },
  reservas: { columnas: ['Código', 'Viaje', 'Fecha de reserva', 'Asiento', 'Importe', 'Estado', 'Pago'], fecha: 'Fecha de registro de la reserva',
    fila: fila => [fila.codigo, fila.viaje, fechaHora(fila.fecha), fila.asiento, money(fila.precio), fila.estado, Number(fila.pagada) ? 'Registrado' : 'Sin pago'] },
  pasajeros: { columnas: ['Pasajero', 'Documento', 'Reservas', 'Confirmadas', 'Anuladas'], fecha: 'Fecha de registro de la reserva',
    fila: fila => [fila.nombre, `${fila.tipoDocumento} ${fila.dni}`, fila.reservas, fila.confirmadas, fila.anuladas] },
  pagos: { columnas: ['Reserva', 'Estado de la reserva', 'Monto', 'Método', 'Fecha de pago'], fecha: 'Fecha de pago',
    fila: fila => [fila.reserva, fila.estado, money(fila.monto), fila.metodo, fechaHora(fila.fechaPago)] },
};

function fechaHora(valor) {
  return valor ? `${formatDate(valor.slice(0, 10))} · ${valor.slice(11, 16)}` : '—';
}

async function generarReporte(event) {
  event.preventDefault();
  const formulario = event.currentTarget;
  const boton = formulario.querySelector('[type="submit"]');
  const { tipo, desde, hasta } = Object.fromEntries(new FormData(formulario));
  const reporte = reportes[tipo];
  boton.disabled = true;
  $('#reportes-resumen').textContent = 'Generando…';
  $('#reportes-periodo').textContent = '';
  $('#reportes-table').replaceChildren();
  try {
    const params = new URLSearchParams({ desde, hasta, tipo });
    const { [tipo]: filas } = await pedirAdmin(`reportes.php?${params}`);
    $('#reportes-periodo').textContent = `${reporte.fecha} · ${formatDate(desde)} a ${formatDate(hasta)}`;
    let resumen = `${filas.length} ${filas.length === 1 ? 'registro' : 'registros'}`;
    if (tipo === 'pagos') {
      resumen += ` · Cobros registrados: ${money(filas.reduce((total, fila) => total + Number(fila.monto), 0))}`;
      const anuladas = filas.filter(fila => fila.estado === 'Anulada');
      if (anuladas.length) resumen += ` · En reservas anuladas: ${money(anuladas.reduce((total, fila) => total + Number(fila.monto), 0))}`;
    }
    $('#reportes-resumen').textContent = resumen;
    $('#reportes-table').replaceChildren(filas.length
      ? generarTabla(reporte.columnas, filas.map(fila => el('tr', {}, reporte.fila(fila).map(valor => el('td', {}, valor ?? '—')))), 'Resultados del reporte')
      : emptyState('Sin resultados para el período', 'Selecciona otras fechas.'));
  } catch (error) {
    $('#reportes-resumen').textContent = '';
    setMessage(notice, error.message);
  } finally {
    boton.disabled = false;
  }
}

export function prepararOperaciones(tabla) {
  generarTabla = tabla;
  $('#catalogo-search').addEventListener('input', renderCatalogo);
  $('#catalogo-new').addEventListener('click', () => editarRegistro(tipoCatalogo));
  for (const boton of [$('#new-reservation'), $('#dashboard-new-reservation')]) {
    boton.addEventListener('click', async () => {
      boton.disabled = true;
      try { await abrirReserva(); }
      catch (error) { setMessage(notice, error.message); }
      finally { boton.disabled = false; }
    });
  }
  $('#reportes-desde').value = `${fechaPeru().slice(0, 7)}-01`;
  $('#reportes-hasta').value = fechaPeru().slice(0, 10);
  $('#reportes-form').addEventListener('submit', generarReporte);
  $('#operacion-close').addEventListener('click', () => { if (!guardando) dialog.close(); });
  dialog.addEventListener('cancel', event => { if (guardando) event.preventDefault(); });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (guardando || !guardar) return;
    const valores = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, value.trim()]));
    guardando = true;
    $('#operacion-fields').disabled = true;
    $('#operacion-close').disabled = true;
    $('#operacion-submit').disabled = true;
    setMessage($('#operacion-error'), '');
    try {
      const mensaje = await guardar(valores);
      dialog.close();
      setMessage(notice, mensaje, 'success');
      if (!$('#catalogo-view').hidden) await mostrarCatalogo(tipoCatalogo);
    } catch (error) {
      setMessage(dialog.open ? $('#operacion-error') : notice, error.message);
    } finally {
      guardando = false;
      $('#operacion-fields').disabled = false;
      $('#operacion-close').disabled = false;
      $('#operacion-submit').disabled = false;
    }
  });
}
