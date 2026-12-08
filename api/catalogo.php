<?php
require_once __DIR__ . '/autenticacion.php';
$editar = ($_SERVER['REQUEST_METHOD'] ?? '') === 'POST';
$conexion = iniciarPeticion($editar ? 'POST' : 'GET');

function ciudadValida($ciudad) {
    return is_string($ciudad) && mb_strlen($ciudad) >= 2 && mb_strlen($ciudad) <= 100
        && preg_match("/^[\p{L}\p{M}\d .’'-]+$/u", $ciudad);
}

try {
    exigirAdministrador($conexion, $editar);
    if (!$editar) {
        responder([
            'rutas' => consultar($conexion, 'SELECT rutaID AS id, origen, destino, activa FROM Rutas ORDER BY activa DESC, origen, destino')->fetchAll(),
            'vehiculos' => consultar($conexion, 'SELECT vehiculoID AS id, placa, capacidad, estado FROM Vehiculos ORDER BY placa')->fetchAll()
        ]);
    }
    $datos = leerJson();
    $tipo = $datos['tipo'] ?? null;
    $id = array_key_exists('id', $datos) ? filter_var($datos['id'], FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]) : null;
    if ($id === false || !in_array($tipo, ['rutas', 'vehiculos'], true)) responder(['error' => 'El registro indicado no es válido.'], 422);

    if ($tipo === 'rutas') {
        $origen = is_string($datos['origen'] ?? null) ? trim($datos['origen']) : '';
        $destino = is_string($datos['destino'] ?? null) ? trim($datos['destino']) : '';
        $activa = $datos['activa'] ?? true;
        if (!ciudadValida($origen) || !ciudadValida($destino) || !is_bool($activa)) {
            responder(['error' => 'Ingresa un origen y un destino válidos.'], 422);
        }
        $mismaCiudad = consultar($conexion, 'SELECT CONVERT(? USING utf8mb4) COLLATE utf8mb4_unicode_ci = CONVERT(? USING utf8mb4) COLLATE utf8mb4_unicode_ci',
            [$origen, $destino])->fetchColumn();
        if ($mismaCiudad) responder(['error' => 'El origen y el destino deben ser diferentes.'], 422);

        // Serializa nuevas combinaciones sin exigir que las bases antiguas ya estén libres de duplicados.
        $bloqueo = consultar($conexion, "SELECT GET_LOCK(CONCAT('ruta_catalogo_', MD5(DATABASE())), 5)")->fetchColumn();
        if (!$bloqueo) responder(['error' => 'El catálogo se está actualizando. Intenta nuevamente.'], 409);
        $conexion->beginTransaction();
        $actual = $id ? consultar($conexion, 'SELECT * FROM Rutas WHERE rutaID = ? FOR UPDATE', [$id])->fetch() : null;
        if ($id && !$actual) {
            $conexion->rollBack();
            responder(['error' => 'La ruta no existe.'], 404);
        }
        $cambiaTrayecto = !$actual || $actual['origen'] !== $origen || $actual['destino'] !== $destino;
        if ($cambiaTrayecto && $id && consultar($conexion, 'SELECT viajeID FROM Viajes WHERE rutaID = ? LIMIT 1', [$id])->fetch()) {
            $conexion->rollBack();
            responder(['error' => 'La ruta tiene viajes registrados. Crea otra ruta para un nuevo trayecto.'], 409);
        }
        if ($cambiaTrayecto && consultar($conexion, 'SELECT rutaID FROM Rutas WHERE origen = ? AND destino = ? AND rutaID <> ?',
            [$origen, $destino, $id ?? 0])->fetch()) {
            $conexion->rollBack();
            responder(['error' => 'Ya existe una ruta para ese trayecto.'], 409);
        }
        if ($id && !$activa && consultar($conexion, "SELECT viajeID FROM Viajes WHERE rutaID = ?
            AND (estado = 'En ejecucion' OR (estado = 'Programado' AND COALESCE(fechaRetorno, fechaLlegada, fechaSalida) >= NOW())) LIMIT 1", [$id])->fetch()) {
            $conexion->rollBack();
            responder(['error' => 'Finaliza, cancela o reasigna sus viajes activos antes de dar de baja la ruta.'], 409);
        }
        if ($id) consultar($conexion, 'UPDATE Rutas SET origen = ?, destino = ?, activa = ? WHERE rutaID = ?', [$origen, $destino, (int) $activa, $id]);
        else consultar($conexion, 'INSERT INTO Rutas (origen, destino, activa) VALUES (?, ?, ?)', [$origen, $destino, (int) $activa]);
        $nuevo = $id ?: (int) $conexion->lastInsertId();
        $conexion->commit();
        consultar($conexion, "SELECT RELEASE_LOCK(CONCAT('ruta_catalogo_', MD5(DATABASE())))");
        responder(['id' => $nuevo], $id ? 200 : 201);
    }

    $placa = is_string($datos['placa'] ?? null) ? strtoupper(trim($datos['placa'])) : '';
    $capacidad = filter_var($datos['capacidad'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
    $estado = $datos['estado'] ?? null;
    if (!preg_match('/^[A-Z0-9][A-Z0-9-]{2,14}$/', $placa) || !$capacidad || $capacidad > 150 ||
        !in_array($estado, ['Operativo', 'Mantenimiento', 'Baja'], true)) {
        responder(['error' => 'Ingresa una placa válida, una capacidad de 1 a 150 y un estado operativo.'], 422);
    }
    $conexion->beginTransaction();
    if ($id) {
        $actual = consultar($conexion, 'SELECT * FROM Vehiculos WHERE vehiculoID = ? FOR UPDATE', [$id])->fetch();
        if (!$actual) {
            $conexion->rollBack();
            responder(['error' => 'El vehículo no existe.'], 404);
        }
        $viajes = consultar($conexion, "SELECT COALESCE(capacidadProgramada, ?) AS capacidad FROM Viajes WHERE vehiculoID = ?
            AND (estado = 'En ejecucion' OR (estado = 'Programado' AND COALESCE(fechaRetorno, fechaLlegada, fechaSalida) >= NOW()))",
            [$actual['capacidad'], $id])->fetchAll(PDO::FETCH_COLUMN);
        if ($viajes && (($estado !== $actual['estado'] && $estado !== 'Operativo') || max($viajes) > $capacidad)) {
            $conexion->rollBack();
            responder(['error' => 'El vehículo tiene viajes activos. Reasígnalos o cambia su estado antes de reducir la capacidad asignada o retirar el bus.'], 409);
        }
        consultar($conexion, 'UPDATE Vehiculos SET placa = ?, capacidad = ?, estado = ? WHERE vehiculoID = ?', [$placa, $capacidad, $estado, $id]);
    } else {
        consultar($conexion, 'INSERT INTO Vehiculos (placa, capacidad, estado) VALUES (?, ?, ?)', [$placa, $capacidad, $estado]);
    }
    $nuevo = $id ?: (int) $conexion->lastInsertId();
    $conexion->commit();
    responder(['id' => $nuevo], $id ? 200 : 201);
} catch (PDOException $error) {
    if (($error->errorInfo[1] ?? 0) === 1062) {
        if ($conexion->inTransaction()) $conexion->rollBack();
        responder(['error' => 'Ya hay un vehículo con esa placa.'], 409);
    }
    errorServidor($conexion, $error);
}
