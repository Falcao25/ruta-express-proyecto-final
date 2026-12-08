<?php
require_once __DIR__ . '/autenticacion.php';
$conexion = iniciarPeticion('GET');

try {
    exigirAdministrador($conexion);
    $inicioMes = new DateTimeImmutable('first day of this month midnight');
    $intervalo = [$inicioMes->format('Y-m-d H:i:s'), $inicioMes->modify('+1 month')->format('Y-m-d H:i:s')];

    $conexion->beginTransaction();
    $flota = consultar($conexion, 'SELECT estado, COUNT(*) AS cantidad FROM Vehiculos GROUP BY estado')
        ->fetchAll(PDO::FETCH_KEY_PAIR);
    $cobros = consultar($conexion, "SELECT COUNT(*) AS cantidad, COALESCE(SUM(p.monto), 0) AS total,
        COALESCE(SUM(CASE WHEN r.estado = 'Anulada' THEN p.monto ELSE 0 END), 0) AS enAnuladas
        FROM Pagos p JOIN Reservas r ON r.reservaID = p.reservaID WHERE p.fechaPago >= ? AND p.fechaPago < ?", $intervalo)->fetch();
    $atencion = consultar($conexion, 'SELECT COUNT(*) AS cantidad,
        AVG(TIMESTAMPDIFF(SECOND, fecha, fechaConfirmacion)) AS promedioSegundos
        FROM Reservas WHERE fechaConfirmacion >= ? AND fechaConfirmacion < ? AND fechaConfirmacion >= fecha', $intervalo)->fetch();
    $conexion->commit();

    responder(['resumen' => [
        'mes' => $inicioMes->format('Y-m'),
        'flota' => array_map('intval', $flota),
        'cobros' => [
            'cantidad' => (int) $cobros['cantidad'], 'total' => (float) $cobros['total'], 'enAnuladas' => (float) $cobros['enAnuladas']
        ],
        'atencion' => [
            'cantidad' => (int) $atencion['cantidad'],
            'promedioSegundos' => $atencion['promedioSegundos'] === null ? null : (int) round($atencion['promedioSegundos'])
        ]
    ]]);
} catch (Exception $error) {
    errorServidor($conexion, $error);
}
