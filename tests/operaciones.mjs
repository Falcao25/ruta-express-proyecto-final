import assert from 'node:assert/strict';

const base = process.argv[2] || 'http://127.0.0.1:8000';
const sufijo = Date.now().toString(36).toUpperCase();
const fechaPeru = (desfase = 0) => new Date(Date.now() - 5 * 3600000 + desfase).toISOString().slice(0, 16);
const diaActual = fechaPeru().slice(0, 10);
const manana = fechaPeru(86400000).slice(0, 10);

function clienteApi() {
  let cookie = '';
  let csrf = '';
  return async (archivo, datos, esperado = 200) => {
    const headers = { Cookie: cookie };
    if (datos !== undefined) Object.assign(headers, { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf });
    const respuesta = await fetch(`${base}/api/${archivo}`, {
      method: datos === undefined ? 'GET' : 'POST', headers, body: datos === undefined ? undefined : JSON.stringify(datos),
    });
    if (respuesta.headers.has('set-cookie')) cookie = respuesta.headers.get('set-cookie').split(';')[0];
    const contenido = await respuesta.json();
    assert.equal(respuesta.status, esperado, `${archivo}: ${contenido.error || respuesta.status}`);
    if (contenido.csrf) csrf = contenido.csrf;
    return contenido;
  };
}

const admin = clienteApi();
const asesor = clienteApi();
const publico = clienteApi();
for (const [api, nombreRol, prefijo] of [[admin, 'Administrador', 'RUTA_TEST'], [asesor, 'Asesor', 'RUTA_TEST_ASESOR']]) {
  const username = process.env[`${prefijo}_USER`];
  const password = process.env[`${prefijo}_PASSWORD`];
  assert(username && password, `Proporciona ${prefijo}_USER y ${prefijo}_PASSWORD para una base exclusiva de pruebas.`);
  await api('sesion.php');
  assert.equal((await api('login.php', { username, password })).usuario.rol, nombreRol);
}

await publico('clientes.php', undefined, 401);
await publico('resumen.php', undefined, 401);
await asesor('catalogo.php', undefined, 403);
await asesor('resumen.php', undefined, 403);
await asesor(`reportes.php?tipo=pagos&desde=${diaActual}&hasta=${diaActual}`, undefined, 403);
await asesor('guardar-viaje.php', {}, 403);
await asesor('estado-viaje.php', {}, 403);
await asesor('pagos.php', {}, 403);

const ficha = {
  nombres: 'Andrea', apellidos: 'Salas', tipoDocumento: 'CE', numeroDocumento: `T${sufijo}`,
  telefono: '987654321', correo: 'pruebas@example.com',
};
const clienteID = (await asesor('clientes.php', ficha, 201)).id;
await asesor('clientes.php', ficha, 409);
await asesor('clientes.php', { id: clienteID, activo: false }, 403);
await asesor('clientes.php', { ...ficha, id: clienteID, correo: 'edicion@example.com' });
assert((await asesor('clientes.php')).clientes.some(cliente => Number(cliente.id) === clienteID && cliente.correo === 'edicion@example.com'));

const ruta = { tipo: 'rutas', origen: `Origen ${sufijo}`, destino: `Destino ${sufijo}`, activa: true };
const rutaID = (await admin('catalogo.php', ruta, 201)).id;
await admin('catalogo.php', { ...ruta, origen: ruta.origen.toLowerCase() }, 409);
const bus = { tipo: 'vehiculos', placa: `T-${sufijo}`, capacidad: 18, estado: 'Operativo' };
const vehiculoID = (await admin('catalogo.php', bus, 201)).id;
await admin('catalogo.php', bus, 409);
assert((await publico('viajes.php')).rutas.some(item => item.origen === ruta.origen && item.destino === ruta.destino));

const salida = {
  rutaID, vehiculoID, fechaSalida: `${manana}T09:00`, fechaLlegada: `${manana}T12:00`,
  fechaRetorno: `${manana}T18:00`, itinerario: 'Parada en el terminal principal', servicio: 'Semi cama', precio: '55.00',
};
const { viaje } = await admin('guardar-viaje.php', salida, 201);
assert.equal(viaje.itinerario, salida.itinerario);
assert.equal(viaje.fechaRetorno, salida.fechaRetorno);
await admin('guardar-viaje.php', { ...salida, fechaSalida: `${manana}T14:00`, fechaLlegada: `${manana}T15:00` }, 409);
await admin('catalogo.php', { ...ruta, id: rutaID, activa: false }, 409);
await admin('catalogo.php', { ...bus, id: vehiculoID, estado: 'Mantenimiento' }, 409);

const peticion = { viajeId: viaje.id, asiento: 1, clienteID, version: viaje.version };
await publico('guardar-reserva.php', peticion, 401);
await admin('clientes.php', { id: clienteID, activo: false });
await asesor('guardar-reserva.php', peticion, 409);
const { fechaRetorno, itinerario, ...datosCompatibles } = salida;
const trasEditar = (await admin('guardar-viaje.php', { ...datosCompatibles, id: viaje.id, version: viaje.version })).viaje;
assert.equal(trasEditar.fechaRetorno, fechaRetorno);
assert.equal(trasEditar.itinerario, itinerario);
await publico('guardar-reserva.php', { viajeId: viaje.id, asiento: 1, pasajero: ficha, version: viaje.version }, 409);
await admin('clientes.php', { id: clienteID, activo: true });
const { reserva } = await asesor('guardar-reserva.php', { ...peticion, version: trasEditar.version }, 201);
const pago = { id: reserva.id, monto: '55.00', metodo: 'Efectivo', fecha: fechaPeru() };
const { resumen: antes } = await admin('resumen.php');
await admin('pagos.php', pago, 409);
await asesor('estado-reserva.php', { id: reserva.id, estado: 'confirmada' });
await admin('pagos.php', { ...pago, monto: '54.99' }, 422);
assert.equal((await admin('pagos.php', { ...pago, fecha: fechaPeru() }, 201)).reserva.pago.monto, 55);
await admin('pagos.php', pago, 409);
await asesor('estado-reserva.php', { id: reserva.id, estado: 'anulada' }, 403);
const consulta = { codigo: reserva.codigo, documento: ficha.numeroDocumento };
const boleto = (await publico('consultar-reserva.php', consulta)).reserva;
assert.equal(boleto.pagada, true);
assert(!Object.hasOwn(boleto, 'pago'));

assert.equal((await admin('estado-viaje.php', { id: viaje.id, estado: 'Cancelado' })).reservasAnuladas, 1);
const { resumen: despues } = await admin('resumen.php');
assert.equal(despues.cobros.cantidad, antes.cobros.cantidad + 1);
assert.equal(despues.cobros.total, antes.cobros.total + 55);
assert.equal(despues.cobros.enAnuladas, antes.cobros.enAnuladas + 55);
assert.equal(despues.atencion.cantidad, antes.atencion.cantidad + 1);
assert(despues.atencion.promedioSegundos >= 0);
assert(despues.flota.Operativo >= 1);
assert.equal((await publico('consultar-reserva.php', consulta)).reserva.estado, 'anulada');
assert.equal((await admin('reservas.php')).reservas.find(item => item.id === reserva.id).pago.monto, 55);
await admin('estado-viaje.php', { id: viaje.id, estado: 'En ejecucion' }, 409);

const segundo = (await admin('guardar-viaje.php', salida, 201)).viaje;
await admin('estado-viaje.php', { id: segundo.id, estado: 'En ejecucion' });
await admin('estado-viaje.php', { id: segundo.id, estado: 'Finalizado' });
await admin('catalogo.php', { ...ruta, id: rutaID, activa: false });
await admin('catalogo.php', { ...bus, id: vehiculoID, capacidad: 10, estado: 'Baja' });
const datosPublicos = await publico('viajes.php');
assert(!datosPublicos.rutas.some(item => item.origen === ruta.origen));
assert.equal(datosPublicos.viajes.find(item => item.id === segundo.id).capacidad, 18);

for (const [tipo, comprobar, dia] of [
  ['viajes', fila => fila.codigo === segundo.codigo && fila.estado === 'Finalizado', manana],
  ['reservas', fila => fila.codigo === reserva.codigo && fila.estado === 'Anulada', diaActual],
  ['pasajeros', fila => fila.dni === ficha.numeroDocumento && Number(fila.anuladas) === 1, diaActual],
  ['pagos', fila => fila.reserva === reserva.codigo && fila.estado === 'Anulada' && Number(fila.monto) === 55, diaActual],
]) {
  const consulta = await admin(`reportes.php?tipo=${tipo}&desde=${dia}&hasta=${dia}`);
  assert(consulta[tipo].some(comprobar), `El reporte de ${tipo} incluye los datos registrados.`);
}
console.log('✓ Clientes, rutas, flota, programación y estados de viaje, reservas de asesor, pagos y cuatro reportes');
