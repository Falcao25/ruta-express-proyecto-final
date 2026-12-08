<?php
require_once __DIR__ . '/funciones.php';
require_once __DIR__ . '/autenticacion.php';
$conexion = iniciarPeticion('POST');

try {
    $usuario = exigirAdministrador($conexion, true);
    $datos = leerJson();
    $id = isset($datos['id']) ? filter_var($datos['id'], FILTER_VALIDATE_INT) : null;
    $rutaID = filter_var($datos['rutaID'] ?? null, FILTER_VALIDATE_INT);
    $vehiculoID = filter_var($datos['vehiculoID'] ?? null, FILTER_VALIDATE_INT);
    $salida = fechaFormulario($datos['fechaSalida'] ?? null);
    $llegada = fechaFormulario($datos['fechaLlegada'] ?? null);
    $retornoIngresado = $datos['fechaRetorno'] ?? '';
    $retorno = fechaFormulario($retornoIngresado);
    $servicio = $datos['servicio'] ?? '';
    $precio = $datos['precio'] ?? null;
    $errores = [];
    if (isset($datos['id']) && (!$id || $id < 1)) $errores['id'] = 'El viaje indicado no es válido.';
    if (!$rutaID || $rutaID < 1) $errores['rutaID'] = 'Selecciona una ruta.';
    if (!$vehiculoID || $vehiculoID < 1) $errores['vehiculoID'] = 'Selecciona un vehículo.';
    if (!$salida || $salida->getTimestamp() <= time()) $errores['fechaSalida'] = 'La salida debe ser posterior a la fecha y hora actuales.';
    if (!$llegada || ($salida && $llegada <= $salida)) $errores['fechaLlegada'] = 'La llegada debe ser posterior a la salida.';
    if ($retornoIngresado !== '' && (!$retorno || ($llegada && $retorno <= $llegada))) {
        $errores['fechaRetorno'] = 'El retorno debe ser posterior a la llegada.';
    }
    if (!in_array($servicio, ['Semi cama', 'Cama ejecutivo'], true)) $errores['servicio'] = 'Selecciona un servicio válido.';
    if (!is_string($precio) || !preg_match('/^\d{1,6}(\.\d{1,2})?$/', $precio) || (float) $precio <= 0) {
        $errores['precio'] = 'Ingresa un precio mayor que cero, con hasta dos decimales.';
    }
    if ($errores) responder(['error' => 'Revisa los datos del viaje.', 'campos' => $errores], 422);

    $conexion->beginTransaction();
    $anterior = null;
    if ($id) {
        $anterior = consultar($conexion, 'SELECT * FROM Viajes WHERE viajeID = ? FOR UPDATE', [$id])->fetch();
        if (!$anterior || $anterior['estado'] !== 'Programado' || strtotime($anterior['fechaSalida']) <= time()) {
            $conexion->rollBack();
            responder(['error' => 'Solo se pueden editar viajes programados que todavía no hayan salido.'], 409);
        }
    }
    // Bloquear los vehículos en el mismo orden evita programaciones simultáneas del mismo bus.
    $idsVehiculos = [$vehiculoID];
    if ($anterior) $idsVehiculos[] = (int) $anterior['vehiculoID'];
    $idsVehiculos = array_unique($idsVehiculos);
    sort($idsVehiculos);
    $vehiculo = null;
    $capacidadAnterior = null;
    foreach ($idsVehiculos as $idVehiculo) {
        $fila = consultar($conexion, 'SELECT * FROM Vehiculos WHERE vehiculoID = ? FOR UPDATE', [$idVehiculo])->fetch();
        if ($idVehiculo === $vehiculoID) $vehiculo = $fila;
        if ($anterior && $idVehiculo == $anterior['vehiculoID'] && $fila) {
            $capacidadAnterior = (int) ($anterior['capacidadProgramada'] ?? $fila['capacidad']);
        }
    }
    if (!$vehiculo || $vehiculo['estado'] !== 'Operativo' || (int) $vehiculo['capacidad'] < 1) {
        $conexion->rollBack();
        responder(['error' => 'Selecciona un vehículo operativo con capacidad válida.', 'campos' => ['vehiculoID' => 'Este vehículo no está disponible.']], 422);
    }
    $ruta = consultar($conexion, 'SELECT origen, destino, activa FROM Rutas WHERE rutaID = ? FOR UPDATE', [$rutaID])->fetch();
    if (!$ruta || !$ruta['activa'] || $ruta['origen'] === $ruta['destino']) {
        $conexion->rollBack();
        responder(['error' => 'Selecciona una ruta válida.', 'campos' => ['rutaID' => 'La ruta no está disponible.']], 422);
    }
    $salidaSql = $salida->format('Y-m-d H:i:s');
    $llegadaSql = $llegada->format('Y-m-d H:i:s');
    $retornoSql = $retorno ? $retorno->format('Y-m-d H:i:s') : null;
    if (!array_key_exists('fechaRetorno', $datos)) $retornoSql = $anterior['fechaRetorno'] ?? null;
    if ($retornoSql !== null && $retornoSql <= $llegadaSql) {
        $conexion->rollBack();
        responder(['error' => 'El retorno debe ser posterior a la llegada.', 'campos' => ['fechaRetorno' => 'Revisa la fecha de retorno.']], 422);
    }
    $itinerario = array_key_exists('itinerario', $datos) ? $datos['itinerario'] : ($anterior['itinerario'] ?? '');
    if (!is_string($itinerario) || mb_strlen(trim($itinerario)) > 1000) {
        $conexion->rollBack();
        responder(['error' => 'El itinerario admite hasta 1000 caracteres.', 'campos' => ['itinerario' => 'Revisa el itinerario.']], 422);
    }
    $itinerario = trim($itinerario) !== '' ? trim($itinerario) : null;
    $capacidad = $anterior && $vehiculoID == $anterior['vehiculoID'] ? $capacidadAnterior : (int) $vehiculo['capacidad'];
    if ($anterior) {
        $anterior['capacidad'] = $capacidadAnterior;
        if (!is_string($datos['version'] ?? null) || !hash_equals(versionViaje($anterior), $datos['version'])) {
            $conexion->rollBack();
            responder(['error' => 'Otro usuario modificó el viaje. Cierra el formulario y vuelve a abrirlo para ver los datos actuales.'], 409);
        }
        $reservas = consultar($conexion, "SELECT reservaID FROM Reservas WHERE viajeID = ? AND estado <> 'Anulada' FOR UPDATE", [$id])->fetchAll();
        $cambiaDatos = $rutaID != $anterior['rutaID'] || $vehiculoID != $anterior['vehiculoID'] ||
            $salidaSql !== $anterior['fechaSalida'] || $llegadaSql !== $anterior['fechaLlegada'] ||
            $retornoSql !== $anterior['fechaRetorno'] || $itinerario !== $anterior['itinerario'] || $servicio !== $anterior['servicio'];
        if ($reservas && $cambiaDatos) {
            $conexion->rollBack();
            responder(['error' => 'Este viaje tiene reservas activas. Solo puedes cambiar el precio para nuevas reservas.'], 409);
        }
        $ocupados = json_decode($anterior['asientosIniciales'] ?? '[]', true) ?: [];
        if ($ocupados && max($ocupados) > $capacidad) {
            $conexion->rollBack();
            responder(['error' => 'El vehículo no tiene capacidad para los asientos ocupados de este viaje.'], 409);
        }
    }
    // Una lectura normal evita bloquear otros viajes; la exclusión se coordina con el bus bloqueado.
    $cruce = consultar($conexion, "SELECT codigo FROM Viajes WHERE vehiculoID = ? AND viajeID <> ?
        AND estado IN ('Programado', 'En ejecucion') AND fechaSalida < ?
        AND (fechaLlegada IS NULL OR COALESCE(fechaRetorno, fechaLlegada) > ?) LIMIT 1",
        [$vehiculoID, $id ?: 0, $retornoSql ?? $llegadaSql, $salidaSql])->fetch();
    if ($cruce) {
        $conexion->rollBack();
        responder(['error' => 'El vehículo ya tiene otro viaje durante ese horario. Elige otro bus u horario.',
            'campos' => ['vehiculoID' => 'El horario se cruza con otro viaje de este vehículo.']], 409);
    }
    if ($anterior) {
        consultar($conexion, 'UPDATE Viajes SET rutaID = ?, vehiculoID = ?, fechaSalida = ?, fechaLlegada = ?,
            fechaRetorno = ?, itinerario = ?, capacidadProgramada = ?, servicio = ?, precio = ? WHERE viajeID = ?',
            [$rutaID, $vehiculoID, $salidaSql, $llegadaSql, $retornoSql, $itinerario, $capacidad, $servicio, $precio, $id]);
    } else {
        $codigo = 'V-' . strtoupper(bin2hex(random_bytes(5)));
        consultar($conexion, "INSERT INTO Viajes (rutaID, vehiculoID, usuarioID, fechaSalida, estado, codigo,
            fechaLlegada, fechaRetorno, itinerario, capacidadProgramada, servicio, precio, asientosIniciales)
            VALUES (?, ?, ?, ?, 'Programado', ?, ?, ?, ?, ?, ?, ?, '[]')",
            [$rutaID, $vehiculoID, $usuario['id'], $salidaSql, $codigo, $llegadaSql, $retornoSql, $itinerario, $capacidad, $servicio, $precio]);
        $id = (int) $conexion->lastInsertId();
    }
    $conexion->commit();
    $viajes = listarViajes($conexion);
    foreach ($viajes as $viaje) {
        if ($viaje['id'] === (string) $id) responder(['viaje' => $viaje], $anterior ? 200 : 201);
    }
} catch (Exception $error) {
    errorServidor($conexion, $error);
}
