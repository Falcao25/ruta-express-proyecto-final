<?php
require_once __DIR__ . '/funciones.php';
require_once __DIR__ . '/autenticacion.php';
$conexion = iniciarPeticion('POST');

try {
    exigirAdministrador($conexion, true);
    $datos = leerJson();
    $id = filter_var($datos['id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
    $estado = $datos['estado'] ?? null;
    if (!$id || !in_array($estado, ['En ejecucion', 'Finalizado', 'Cancelado'], true)) {
        responder(['error' => 'Selecciona un viaje y un estado válidos.'], 422);
    }
    $conexion->beginTransaction();
    $viaje = consultar($conexion, 'SELECT * FROM Viajes WHERE viajeID = ? FOR UPDATE', [$id])->fetch();
    if (!$viaje) {
        $conexion->rollBack();
        responder(['error' => 'El viaje no existe.'], 404);
    }
    $permitidos = ['Programado' => ['En ejecucion', 'Cancelado'], 'En ejecucion' => ['Finalizado', 'Cancelado']];
    if (!in_array($estado, $permitidos[$viaje['estado']] ?? [], true)) {
        $conexion->rollBack();
        responder(['error' => 'La transición solicitada ya no está disponible.'], 409);
    }
    if ($estado === 'En ejecucion') {
        $vehiculo = consultar($conexion, 'SELECT estado FROM Vehiculos WHERE vehiculoID = ? FOR UPDATE', [$viaje['vehiculoID']])->fetchColumn();
        $otro = consultar($conexion, "SELECT viajeID FROM Viajes WHERE vehiculoID = ? AND estado = 'En ejecucion' LIMIT 1",
            [$viaje['vehiculoID']])->fetch();
        $rutaActiva = consultar($conexion, 'SELECT activa FROM Rutas WHERE rutaID = ? FOR UPDATE', [$viaje['rutaID']])->fetchColumn();
        if ($vehiculo !== 'Operativo' || $otro || !$rutaActiva) {
            $conexion->rollBack();
            responder(['error' => 'Solo se puede iniciar el viaje con un vehículo operativo y libre y una ruta activa.'], 409);
        }
    }
    $anuladas = 0;
    if ($estado === 'Cancelado') {
        $anuladas = consultar($conexion, "UPDATE Reservas SET estado = 'Anulada' WHERE viajeID = ? AND estado <> 'Anulada'", [$id])->rowCount();
    }
    consultar($conexion, 'UPDATE Viajes SET estado = ? WHERE viajeID = ?', [$estado, $id]);
    $conexion->commit();
    responder(['id' => $id, 'estado' => $estado, 'reservasAnuladas' => $anuladas]);
} catch (Exception $error) {
    errorServidor($conexion, $error);
}
