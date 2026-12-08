<?php
require_once __DIR__ . '/funciones.php';
require_once __DIR__ . '/autenticacion.php';
$conexion = iniciarPeticion('POST');
try {
    $usuario = exigirPersonal($conexion, true);
    $datos = leerJson();
    $reservaID = filter_var($datos['id'] ?? null, FILTER_VALIDATE_INT);
    $estados = ['confirmada' => 'Confirmada', 'anulada' => 'Anulada'];
    $estado = is_string($datos['estado'] ?? null) ? ($estados[$datos['estado']] ?? null) : null;
    if (!$reservaID || !$estado) {
        responder(['error' => 'Selecciona una reserva y un estado válidos.'], 422);
    }
    $conexion->beginTransaction();
    $referencia = consultar($conexion, 'SELECT viajeID FROM Reservas WHERE reservaID = ?', [$reservaID])->fetch();
    if (!$referencia) {
        $conexion->rollBack();
        responder(['error' => 'La reserva no existe.'], 404);
    }
    // Mantener el mismo orden de bloqueo que al crear una reserva.
    $viaje = consultar($conexion, 'SELECT estado FROM Viajes WHERE viajeID = ? FOR UPDATE', [$referencia['viajeID']])->fetch();
    $reserva = consultar($conexion, 'SELECT estado FROM Reservas WHERE reservaID = ? FOR UPDATE', [$reservaID])->fetch();
    $permitidos = ['Pendiente' => ['Confirmada', 'Anulada'], 'Confirmada' => ['Anulada'], 'Anulada' => []];
    if ($viaje['estado'] === 'Cancelado' || !in_array($estado, $permitidos[$reserva['estado']], true)) {
        $conexion->rollBack();
        responder(['error' => 'La reserva cambió de estado o la operación no está permitida.'], 409);
    }
    if ($estado === 'Anulada' && $usuario['rol'] === 'Asesor' &&
        consultar($conexion, 'SELECT pagoID FROM Pagos WHERE reservaID = ? FOR UPDATE', [$reservaID])->fetch()) {
        $conexion->rollBack();
        responder(['error' => 'Un administrador debe anular las reservas con pago registrado.'], 403);
    }
    if ($estado === 'Confirmada') {
        consultar($conexion, 'UPDATE Reservas SET estado = ?, fechaConfirmacion = NOW() WHERE reservaID = ?', [$estado, $reservaID]);
    } else {
        consultar($conexion, 'UPDATE Reservas SET estado = ? WHERE reservaID = ?', [$estado, $reservaID]);
    }
    $actualizada = obtenerReservas($conexion, 'WHERE r.reservaID = ?', [$reservaID], $usuario['rol'] === 'Administrador')[0];
    $conexion->commit();
    responder(['reserva' => $actualizada]);
} catch (Exception $error) {
    errorServidor($conexion, $error);
}
