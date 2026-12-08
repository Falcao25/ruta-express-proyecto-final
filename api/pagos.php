<?php
require_once __DIR__ . '/funciones.php';
require_once __DIR__ . '/autenticacion.php';
$conexion = iniciarPeticion('POST');

try {
    exigirAdministrador($conexion, true);
    $datos = leerJson();
    $id = filter_var($datos['id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
    $monto = $datos['monto'] ?? null;
    $metodo = $datos['metodo'] ?? null;
    $fecha = fechaFormulario($datos['fecha'] ?? null);
    if (!$id || !is_string($monto) || !preg_match('/^\d{1,6}(\.\d{1,2})?$/', $monto) || (float) $monto <= 0 ||
        !in_array($metodo, ['Efectivo', 'Tarjeta', 'Transferencia'], true) || !$fecha || $fecha->getTimestamp() > time()) {
        responder(['error' => 'Revisa el monto, el método y la fecha de pago.'], 422);
    }
    $conexion->beginTransaction();
    $viajeID = consultar($conexion, 'SELECT viajeID FROM Reservas WHERE reservaID = ?', [$id])->fetchColumn();
    if (!$viajeID) {
        $conexion->rollBack();
        responder(['error' => 'La reserva no existe.'], 404);
    }
    consultar($conexion, 'SELECT viajeID FROM Viajes WHERE viajeID = ? FOR UPDATE', [$viajeID]);
    $reserva = consultar($conexion, 'SELECT precio, estado, fecha FROM Reservas WHERE reservaID = ? FOR UPDATE', [$id])->fetch();
    if ($reserva['estado'] !== 'Confirmada' || consultar($conexion, 'SELECT pagoID FROM Pagos WHERE reservaID = ? FOR UPDATE', [$id])->fetch()) {
        $conexion->rollBack();
        responder(['error' => 'Solo se puede registrar un pago por reserva confirmada.'], 409);
    }
    if ((int) round((float) $monto * 100) !== (int) round((float) $reserva['precio'] * 100) ||
        $fecha->format('Y-m-d H:i') < substr($reserva['fecha'], 0, 16)) {
        $conexion->rollBack();
        responder(['error' => 'Registra el precio completo de la reserva y una fecha igual o posterior a su registro.'], 422);
    }
    consultar($conexion, 'INSERT INTO Pagos (reservaID, monto, metodo, fechaPago) VALUES (?, ?, ?, ?)',
        [$id, $monto, $metodo, $fecha->format('Y-m-d H:i:s')]);
    $actualizada = obtenerReservas($conexion, 'WHERE r.reservaID = ?', [$id], true)[0];
    $conexion->commit();
    responder(['reserva' => $actualizada], 201);
} catch (Exception $error) {
    errorServidor($conexion, $error);
}
