import { getUsuario, pedirAdmin } from '../../shared/auth.js';
import { createStaffReservation, getAvailability, getOccupiedSeats, getTrip, getTrips, refreshData, savePayment, updateTripStatus } from '../../shared/storage.js';
import { el, emptyState, formatDate, isUpcoming, money, setMessage, validatePassenger } from '../../shared/utils.js';
import { coincideBusqueda, etiquetaEstado, textoBusqueda } from './listados.js';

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
let actualizarPlano = null;

const tipos = {
  clientes: { titulo: 'Clientes y pasajeros', nuevo: 'Nuevo cliente', busqueda: 'Nombre, documento o correo',
    descripcion: 'Consulta fichas de pasajeros y actualiza sus datos de contacto.',
    columnas: ['Pasajero', 'Documento', 'Celular', 'Correo', 'Estado'] },
  rutas: { titulo: 'Rutas y destinos', nuevo: 'Nueva ruta', busqueda: 'Origen o destino',
    descripcion: 'Organiza los trayectos disponibles para programar salidas.' },
  vehiculos: { titulo: 'Vehículos', nuevo: 'Nuevo vehículo', busqueda: 'Placa o estado',
    descripcion: 'Revisa el estado de la flota y la capacidad de cada unidad.' },
};
export const esAdministrador = () => getUsuario()?.rol === 'Administrador';
const fechaPeru = () => new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 16);
const estadoViaje = estado => estado === 'En ejecucion' ? 'En ejecución' : estado;
const option = (value, text = value) => el('option', { value, text });
const descripcionSalida = viaje =>
  `${viaje.origen} → ${viaje.destino} · ${formatDate(viaje.fecha)} ${viaje.horaSalida} · ${viaje.codigo || viaje.id}`;

export function refrescarAsientosReserva() {
  if (dialog.open && !guardando) actualizarPlano?.();
}

function campo(nombre, etiqueta, atributos, valor = '', opciones) {
  const id = `operacion-${nombre}`;
  const control = opciones
    ? el('select', { id, name: nombre, ...atributos }, opciones)
    : el('input', { id, name: nombre, ...atributos });
  control.value = valor ?? '';
  return el('div', { className: 'field' }, [el('label', { for: id, text: etiqueta }), control]);
}

function campoFiltrable(nombre, etiqueta, buscar, placeholder, opciones) {
  const eleccion = campo(nombre, etiqueta, { required: true }, '', opciones);
  const selector = eleccion.querySelector('select');
  const busqueda = campo(`${nombre}-busqueda`, buscar, { type: 'search', placeholder });
  const entrada = busqueda.querySelector('input');
  entrada.removeAttribute('name');
  const resultados = el('p', { className: 'small muted', role: 'status', hidden: true });
  entrada.addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); selector.focus(); }
  });
  entrada.addEventListener('input', () => {
    const consulta = textoBusqueda(entrada.value);
    const anterior = selector.value;
    const disponibles = opciones.slice(1).filter(opcion => !opcion.disabled &&
      coincideBusqueda(`${opcion.textContent} ${opcion.dataset.fecha || ''}`, consulta));
    const elegido = opciones.find(opcion => opcion.value === anterior);
    const visibles = elegido?.value && !disponibles.includes(elegido) ? [elegido, ...disponibles] : disponibles;
    selector.replaceChildren(opciones[0], ...visibles);
    selector.value = anterior;
    resultados.hidden = !consulta;
    resultados.textContent = disponibles.length
      ? `${disponibles.length} ${disponibles.length === 1 ? 'coincidencia' : 'coincidencias'}`
      : 'Sin coincidencias. Cambia o limpia la búsqueda.';
  });
  return { selector, contenido: el('div', { className: 'booking-choice' }, [busqueda, eleccion, resultados]) };
}

function abrirOperacion(titulo, contenido, ejecutar, accion = 'Guardar') {
  if (dialog.open) return;
  actualizarPlano = null;
  guardar = ejecutar;
  $('#operacion-title').textContent = titulo;
  $('#operacion-content').replaceChildren(...contenido);
  $('#operacion-submit').textContent = accion;
  $('#operacion-submit').hidden = !ejecutar;
  $('#operacion-submit').disabled = !ejecutar;
  setMessage($('#operacion-error'), '');
  dialog.showModal();
}

export function abrirPago(reserva) {
  abrirOperacion(`Registrar pago de ${reserva.codigo}`, [
    campo('monto', 'Monto (S/)', { type: 'number', required: true, readonly: true, step: '0.01' }, reserva.precio.toFixed(2)),
    campo('metodo', 'Método de pago', { required: true }, '', [option('', 'Selecciona un método'), ...['Efectivo', 'Tarjeta', 'Transferencia'].map(metodo => option(metodo))]),
    campo('fecha', 'Fecha y hora de pago (Perú)', { type: 'datetime-local', required: true,
      min: reserva.fechaReserva.slice(0, 16), max: fechaPeru() }, fechaPeru()),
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
  const viajes = getTrips().filter(viaje => isUpcoming(viaje) && getAvailability(viaje.id) > 0)
    .sort((a, b) => `${a.fecha}${a.horaSalida}`.localeCompare(`${b.fecha}${b.horaSalida}`));
  const pendientes = [];
  if (!activos.length) pendientes.push(el('a', { className: 'btn btn--secondary', href: '#clientes' }, 'Registrar cliente'));
  if (!viajes.length) pendientes.push(el('a', { className: 'btn btn--secondary', href: '#viajes' }, 'Ver viajes'));
  if (pendientes.length) {
    const aviso = el('p', { text: 'Para crear una reserva necesitas una ficha activa y una salida con asientos libres.' });
    pendientes.forEach(enlace => enlace.addEventListener('click', () => dialog.close()));
    abrirOperacion('Nueva reserva', [aviso, el('div', { className: 'actions' }, pendientes)], null);
    return;
  }
  const campoViaje = campoFiltrable('viajeId', 'Salida', 'Buscar salida', 'Ruta, código o fecha (AAAA-MM-DD)', [
    option('', 'Selecciona una salida'), ...viajes.map(viaje =>
      el('option', { value: viaje.id, text: descripcionSalida(viaje), 'data-fecha': viaje.fecha })),
  ]);
  const select = campoViaje.selector;
  const campoCliente = campoFiltrable('clienteID', 'Cliente o pasajero', 'Buscar cliente', 'Nombre, apellido o documento', [
    option('', 'Selecciona una ficha'), ...activos.map(cliente => option(cliente.id, `${cliente.nombres} ${cliente.apellidos} · ${cliente.numeroDocumento}`)),
  ]);
  const asiento = el('input', { type: 'hidden', name: 'asiento', value: '' });
  const total = el('p', { className: 'booking-total', hidden: true });
  const estado = el('p', { className: 'small muted', role: 'status', text: 'Selecciona una salida para ver el bus.' });
  const cuadricula = el('div', { className: 'seat-grid booking-seat-grid', role: 'group', 'aria-label': 'Asientos del bus' });
  const bus = el('div', { className: 'booking-bus' }, [
    el('div', { className: 'booking-bus__front' }, [
      el('span', { className: 'booking-bus__wheel', 'aria-hidden': 'true' }),
      el('span', { text: 'Frente del bus' }),
    ]),
    cuadricula,
  ]);
  const leyenda = el('div', { className: 'seat-legend' }, [
    ['Disponible', ''], ['Ocupado', ' swatch--occupied'], ['Elegido', ' swatch--selected'],
  ].map(([texto, clase]) => el('span', {}, [el('i', { className: `swatch${clase}`, 'aria-hidden': 'true' }), texto])));
  const plano = el('div', { className: 'booking-plan', hidden: true }, [
    leyenda,
    el('div', { className: 'booking-plan__scroll' }, bus),
  ]);
  let viajeRevisado = null;

  function actualizarAsientos(aviso = '') {
    const viaje = getTrip(select.value);
    if (!viaje || !isUpcoming(viaje) || viaje.version !== viajeRevisado?.version) {
      if (viajeRevisado) {
        const opcion = select.selectedOptions[0];
        if (viaje && opcion) {
          opcion.textContent = descripcionSalida(viaje);
          opcion.dataset.fecha = viaje.fecha;
        }
        if (opcion) opcion.disabled = !viaje || !isUpcoming(viaje);
        select.value = '';
        if (plano.contains(document.activeElement)) select.focus();
        aviso = 'La salida cambió. Vuelve a seleccionarla para revisar sus datos.';
      }
      viajeRevisado = null;
      asiento.value = '';
      total.hidden = true;
      plano.hidden = true;
      estado.textContent = aviso || 'Selecciona una salida para ver el bus.';
    } else {
      const ocupados = getOccupiedSeats(viaje.id);
      if (asiento.value && ocupados.has(Number(asiento.value))) {
        asiento.value = '';
        aviso = 'Ese asiento acaba de ocuparse. Elige otro.';
      }
      const enfocado = document.activeElement;
      Array.from(cuadricula.children).forEach((boton, index) => {
        const numero = index + 1;
        boton.disabled = ocupados.has(numero);
        boton.setAttribute('aria-label', `Asiento ${numero}${boton.disabled ? ', ocupado' : ''}`);
        boton.setAttribute('aria-pressed', String(Number(asiento.value) === numero));
      });
      if (cuadricula.contains(enfocado) && enfocado.disabled) {
        (cuadricula.querySelector('button:not(:disabled)') || select).focus();
      }
      plano.hidden = false;
      const libres = viaje.capacidad - ocupados.size;
      const descripcion = asiento.value ? `Asiento ${asiento.value} elegido.` : 'Elige un asiento en el plano.';
      const texto = libres ? `${libres} ${libres === 1 ? 'asiento libre' : 'asientos libres'}. ${aviso || descripcion}`
        : 'Esta salida está completa. Elige otra.';
      if (estado.textContent !== texto) estado.textContent = texto;
      total.hidden = false;
      total.textContent = asiento.value ? `Asiento ${asiento.value} · ${money(viaje.precio)}` : `Tarifa por asiento · ${money(viaje.precio)}`;
    }
    $('#operacion-submit').disabled = !asiento.value || !campoCliente.selector.value || guardando;
  }

  campoCliente.selector.addEventListener('change', () => actualizarAsientos());
  select.addEventListener('change', () => {
    viajeRevisado = getTrip(select.value);
    asiento.value = '';
    cuadricula.replaceChildren(...Array.from({ length: viajeRevisado?.capacidad || 0 }, (_, index) => {
      const numero = index + 1;
      return el('button', { type: 'button', className: 'seat', onclick: () => {
        asiento.value = String(numero);
        setMessage($('#operacion-error'), '');
        actualizarAsientos();
      } }, numero);
    }));
    plano.querySelector('.booking-plan__scroll').scrollTop = 0;
    setMessage($('#operacion-error'), '');
    actualizarAsientos();
  });
  cuadricula.addEventListener('keydown', event => {
    const paso = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -4, ArrowDown: 4 }[event.key];
    if (!paso) return;
    event.preventDefault();
    const botones = Array.from(cuadricula.children);
    const anterior = botones.indexOf(event.target);
    const horizontal = Math.abs(paso) === 1;
    for (let siguiente = anterior + paso; botones[siguiente]; siguiente += paso) {
      if (horizontal && Math.floor(siguiente / 4) !== Math.floor(anterior / 4)) break;
      if (!botones[siguiente].disabled) {
        botones[siguiente].focus();
        break;
      }
    }
  });
  const datosReserva = el('div', { className: 'stack' }, [
    campoCliente.contenido, campoViaje.contenido, asiento, total,
  ]);
  const selector = el('section', { className: 'booking-seats', 'aria-labelledby': 'booking-plan-title' }, [
    el('h3', { id: 'booking-plan-title', text: 'Plano de asientos' }), estado, plano,
  ]);
  if (dialog.open) return;
  abrirOperacion('Nueva reserva', [el('div', { className: 'staff-booking' }, [datosReserva, selector])], async valores => {
    try {
      const reserva = await createStaffReservation({ ...valores, asiento: Number(valores.asiento), version: viajeRevisado.version });
      return `Reserva ${reserva.codigo} registrada como pendiente.`;
    } catch (error) {
      await refreshData().catch(() => {});
      actualizarAsientos();
      throw error;
    }
  }, 'Crear reserva');
  actualizarPlano = actualizarAsientos;
  actualizarAsientos();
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
  const consulta = textoBusqueda($('#catalogo-search').value);
  const tipo = tipoCatalogo;
  const filas = registros.filter(fila => coincideBusqueda(celdas(tipo, fila).join(' '), consulta));
  $('#catalogo-count').textContent = `${filas.length} ${filas.length === 1 ? 'registro' : 'registros'}`;
  function acciones(fila, identificador) {
    const botones = [el('button', { type: 'button', className: 'btn btn--secondary',
      'aria-label': `Editar ${identificador}`, onclick: () => editarRegistro(tipo, fila) }, 'Editar')];
    if (tipo !== 'vehiculos' && esAdministrador()) {
      const activo = Number(tipo === 'clientes' ? fila.activo : fila.activa);
      botones.push(el('button', { type: 'button', className: 'btn btn--text', onclick: () => cambiarAlta(tipo, fila, !activo) },
        activo ? 'Dar de baja' : 'Reactivar'));
    }
    return el('div', { className: 'actions' }, botones);
  }
  let resultado;
  if (!filas.length) {
    resultado = emptyState('No encontramos registros', consulta ? 'Prueba otra búsqueda.' : 'Agrega un registro para comenzar.');
  } else if (tipo === 'clientes') {
    resultado = generarTabla([...tipos[tipo].columnas, 'Acciones'], filas.map(fila => {
      const [nombre, documento, celular, correo, estado] = celdas(tipo, fila);
      const iniciales = `${fila.nombres.trim().charAt(0)}${fila.apellidos.trim().charAt(0)}`.toLocaleUpperCase('es-PE');
      return el('tr', {}, [
        el('td', {}, el('div', { className: 'catalog-person' }, [
          el('span', { className: 'catalog-person__avatar', 'aria-hidden': 'true', text: iniciales }), el('strong', { text: nombre }),
        ])),
        ...[documento, celular, correo].map(texto => el('td', {}, texto)),
        el('td', {}, etiquetaEstado(estado, Number(fila.activo) ? 'success' : 'neutral')),
        el('td', {}, acciones(fila, nombre)),
      ]);
    }), tipos[tipo].titulo);
  } else {
    resultado = el('ul', { className: 'catalog-grid' }, filas.map(fila => {
      const ruta = tipo === 'rutas';
      const titulo = ruta ? `${fila.origen} a ${fila.destino}` : fila.placa;
      const estado = ruta ? Number(fila.activa) ? 'Activa' : 'De baja' : fila.estado;
      const estadoVisual = etiquetaEstado(estado, { Activa: 'success', Operativo: 'success', Mantenimiento: 'warning' }[estado]);
      const identidad = ruta
        ? el('div', { className: 'route-stops' }, [
          el('div', {}, [el('span', { text: 'Origen' }), el('strong', { text: fila.origen })]),
          el('div', {}, [el('span', { text: 'Destino' }), el('strong', { text: fila.destino })]),
        ])
        : el('div', { className: 'vehicle-identity' }, [
          el('strong', { className: 'vehicle-plate', text: fila.placa }),
          el('span', { className: 'small muted', text: `${fila.capacidad} ${Number(fila.capacidad) === 1 ? 'asiento' : 'asientos'}` }),
        ]);
      return el('li', { className: 'work-panel catalog-card', 'aria-label': titulo }, [
        el('div', { className: 'catalog-card__main' }, [identidad, estadoVisual]),
        acciones(fila, titulo),
      ]);
    }));
  }
  $('#catalogo-table').replaceChildren(resultado);
}

export async function mostrarCatalogo(tipo) {
  const turno = ++secuencia;
  const buscador = $('#catalogo-search');
  const nuevo = $('#catalogo-new');
  if (tipo !== tipoCatalogo) buscador.value = '';
  tipoCatalogo = tipo;
  registros = [];
  $('#catalogo-title').textContent = tipos[tipo].titulo;
  $('#catalogo-descripcion').textContent = tipos[tipo].descripcion;
  $('#catalogo-search-label').textContent = tipo === 'clientes' ? 'Buscar cliente' : tipo === 'rutas' ? 'Buscar ruta' : 'Buscar vehículo';
  buscador.placeholder = tipos[tipo].busqueda;
  nuevo.textContent = tipos[tipo].nuevo;
  nuevo.disabled = true;
  buscador.disabled = true;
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
  } finally {
    if (turno === secuencia) {
      nuevo.disabled = false;
      buscador.disabled = false;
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
  const titulo = { clientes: 'Editar cliente', rutas: 'Editar ruta', vehiculos: 'Editar vehículo' };
  abrirOperacion(fila.id ? titulo[tipo] : tipos[tipo].nuevo, campos, async valores => {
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
  if (boton.disabled) return;
  const { tipo, desde, hasta } = Object.fromEntries(new FormData(formulario));
  const reporte = reportes[tipo];
  const titulo = formulario.querySelector('input[name="tipo"]:checked + span strong').textContent;
  const errorReporte = $('#reportes-error');
  setMessage(errorReporte, '');
  if (hasta < desde) {
    setMessage(errorReporte, 'La fecha final debe ser igual o posterior a la inicial.');
    formulario.elements.hasta.focus();
    return;
  }
  Array.from(formulario.elements).forEach(campo => { campo.disabled = true; });
  boton.textContent = 'Generando…';
  try {
    const params = new URLSearchParams({ desde, hasta, tipo });
    const { [tipo]: filas } = await pedirAdmin(`reportes.php?${params}`);
    $('#reportes-periodo').textContent = `${titulo} · ${reporte.fecha} · ${formatDate(desde)} a ${formatDate(hasta)}`;
    $('#reportes-resultado').hidden = false;
    $('#reportes-cambios').hidden = true;
    let resumen = `${filas.length} ${filas.length === 1 ? 'registro' : 'registros'}`;
    if (tipo === 'pagos') {
      resumen += ` · Cobros registrados: ${money(filas.reduce((total, fila) => total + Number(fila.monto), 0))}`;
      const anuladas = filas.filter(fila => fila.estado === 'Anulada');
      if (anuladas.length) resumen += ` · En reservas anuladas: ${money(anuladas.reduce((total, fila) => total + Number(fila.monto), 0))}`;
    }
    $('#reportes-resumen').textContent = resumen;
    $('#reportes-table').replaceChildren(filas.length
      ? generarTabla(reporte.columnas, filas.map(fila => el('tr', {}, reporte.fila(fila).map(valor => el('td', {}, valor ?? '—')))), titulo)
      : emptyState('Sin resultados para el período', 'Selecciona otras fechas.'));
  } catch (error) {
    setMessage(errorReporte, error.message);
  } finally {
    Array.from(formulario.elements).forEach(campo => { campo.disabled = false; });
    boton.textContent = 'Generar reporte';
  }
}

export function prepararOperaciones(tabla) {
  generarTabla = tabla;
  $('#catalogo-search').addEventListener('input', renderCatalogo);
  $('#catalogo-new').addEventListener('click', () => editarRegistro(tipoCatalogo));
  for (const boton of [$('#new-reservation'), $('#dashboard-new-reservation')]) {
    boton.addEventListener('click', async () => {
      boton.disabled = true;
      const texto = boton.textContent;
      boton.textContent = 'Cargando…';
      try { await abrirReserva(); }
      catch (error) { setMessage(notice, error.message); }
      finally { boton.disabled = false; boton.textContent = texto; }
    });
  }
  $('#reportes-desde').value = `${fechaPeru().slice(0, 7)}-01`;
  $('#reportes-hasta').value = fechaPeru().slice(0, 10);
  $('#reportes-form').addEventListener('submit', generarReporte);
  $('#reportes-form').addEventListener('input', () => {
    $('#reportes-cambios').hidden = !$('#reportes-periodo').textContent;
    setMessage($('#reportes-error'), '');
  });
  $('#operacion-close').addEventListener('click', () => { if (!guardando) dialog.close(); });
  dialog.addEventListener('cancel', event => { if (guardando) event.preventDefault(); });
  dialog.addEventListener('close', () => { if (!dialog.open) actualizarPlano = null; });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (guardando || !guardar) return;
    const valores = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, value.trim()]));
    const boton = $('#operacion-submit');
    const texto = boton.textContent;
    guardando = true;
    $('#operacion-fields').disabled = true;
    $('#operacion-close').disabled = true;
    boton.disabled = true;
    boton.textContent = 'Guardando…';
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
      boton.textContent = texto;
      boton.disabled = !guardar || form.elements.asiento?.value === '';
    }
  });
}
