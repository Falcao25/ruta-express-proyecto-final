<?php
require_once __DIR__ . '/funciones.php';
require_once __DIR__ . '/autenticacion.php';
$editar = ($_SERVER['REQUEST_METHOD'] ?? '') === 'POST';
$conexion = iniciarPeticion($editar ? 'POST' : 'GET');

try {
    $usuario = exigirPersonal($conexion, $editar);
    if (!$editar) {
        $clientes = consultar($conexion, 'SELECT clienteID AS id, nombre AS nombres, apellidos, tipoDocumento,
            dni AS numeroDocumento, telefono, correo, activo FROM Clientes ORDER BY activo DESC, nombre, apellidos')->fetchAll();
        responder(['clientes' => $clientes]);
    }
    $datos = leerJson();
    $id = array_key_exists('id', $datos) ? filter_var($datos['id'], FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]) : null;
    if ($id === false) responder(['error' => 'La ficha indicada no es válida.'], 422);

    if (array_key_exists('activo', $datos)) {
        if ($usuario['rol'] !== 'Administrador') responder(['error' => 'Solo un administrador puede cambiar el estado de la ficha.'], 403);
        if (!$id || !is_bool($datos['activo'])) responder(['error' => 'Selecciona una ficha y un estado válidos.'], 422);
        if (!consultar($conexion, 'SELECT clienteID FROM Clientes WHERE clienteID = ?', [$id])->fetch()) {
            responder(['error' => 'La ficha no existe.'], 404);
        }
        consultar($conexion, 'UPDATE Clientes SET activo = ? WHERE clienteID = ?', [(int) $datos['activo'], $id]);
        responder(['id' => $id]);
    }

    $datos = array_map(static function ($valor) { return is_string($valor) ? trim($valor) : $valor; }, $datos);
    if ($error = validarPasajero($datos)) responder(['error' => $error], 422);
    $valores = [strtoupper($datos['numeroDocumento']), $datos['nombres'], $datos['apellidos'],
        $datos['tipoDocumento'], $datos['telefono'], $datos['correo']];
    if ($id) {
        if (!consultar($conexion, 'SELECT clienteID FROM Clientes WHERE clienteID = ?', [$id])->fetch()) {
            responder(['error' => 'La ficha no existe.'], 404);
        }
        consultar($conexion, 'UPDATE Clientes SET dni = ?, nombre = ?, apellidos = ?, tipoDocumento = ?, telefono = ?, correo = ?
            WHERE clienteID = ?', array_merge($valores, [$id]));
    } else {
        consultar($conexion, 'INSERT INTO Clientes (dni, nombre, apellidos, tipoDocumento, telefono, correo) VALUES (?, ?, ?, ?, ?, ?)', $valores);
    }
    responder(['id' => $id ?: (int) $conexion->lastInsertId()], $id ? 200 : 201);
} catch (PDOException $error) {
    if (($error->errorInfo[1] ?? 0) === 1062) responder(['error' => 'Ya existe una ficha con ese documento.'], 409);
    errorServidor($conexion, $error);
}
