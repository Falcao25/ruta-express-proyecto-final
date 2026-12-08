<?php
require_once __DIR__ . '/funciones.php';
require_once __DIR__ . '/autenticacion.php';
$conexion = iniciarPeticion('GET');

try {
    exigirAdministrador($conexion);
    $desde = isset($_GET['desde']) && is_string($_GET['desde']) ? fechaFormulario($_GET['desde'] . 'T00:00') : null;
    $hasta = isset($_GET['hasta']) && is_string($_GET['hasta']) ? fechaFormulario($_GET['hasta'] . 'T00:00') : null;
    $tipo = $_GET['tipo'] ?? null;
    if (!in_array($tipo, ['viajes', 'reservas', 'pasajeros', 'pagos'], true) ||
        !$desde || !$hasta || $hasta < $desde || $desde->diff($hasta)->days > 365) {
        responder(['error' => 'Selecciona un reporte y un período válido de hasta 366 días.'], 422);
    }
    $intervalo = [$desde->format('Y-m-d H:i:s'), $hasta->modify('+1 day')->format('Y-m-d H:i:s')];
    if ($tipo === 'viajes') {
        $conexion->beginTransaction();
        $filas = array_map(static function ($viaje) {
            return [
                'codigo' => $viaje['codigo'], 'ruta' => $viaje['origen'] . ' → ' . $viaje['destino'],
                'salida' => $viaje['fecha'] . ' ' . $viaje['horaSalida'], 'estado' => $viaje['estado'],
                'capacidad' => $viaje['capacidad'], 'ocupados' => count($viaje['asientosOcupados'])
            ];
        }, listarViajes($conexion, $intervalo));
        $conexion->commit();
        responder([$tipo => $filas]);
    }
    $consultas = [
        'reservas' => 'SELECT r.codigo, v.codigo AS viaje, r.fecha, r.asiento, r.precio, r.estado, p.pagoID IS NOT NULL AS pagada
            FROM Reservas r JOIN Viajes v ON v.viajeID = r.viajeID LEFT JOIN Pagos p ON p.reservaID = r.reservaID
            WHERE r.fecha >= ? AND r.fecha < ? ORDER BY r.fecha DESC, r.reservaID DESC',
        'pasajeros' => "SELECT CONCAT_WS(' ', c.nombre, c.apellidos) AS nombre, c.tipoDocumento, c.dni,
            COUNT(*) AS reservas, SUM(r.estado = 'Confirmada') AS confirmadas, SUM(r.estado = 'Anulada') AS anuladas
            FROM Reservas r JOIN Clientes c ON c.clienteID = r.clienteID WHERE r.fecha >= ? AND r.fecha < ?
            GROUP BY c.clienteID, c.nombre, c.apellidos, c.tipoDocumento, c.dni ORDER BY reservas DESC, nombre",
        'pagos' => 'SELECT r.codigo AS reserva, r.estado, p.monto, p.metodo, p.fechaPago
            FROM Pagos p JOIN Reservas r ON r.reservaID = p.reservaID WHERE p.fechaPago >= ? AND p.fechaPago < ?
            ORDER BY p.fechaPago DESC, p.pagoID DESC'
    ];
    responder([$tipo => consultar($conexion, $consultas[$tipo], $intervalo)->fetchAll()]);
} catch (Exception $error) {
    errorServidor($conexion, $error);
}
