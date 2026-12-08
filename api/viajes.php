<?php
require_once __DIR__ . '/funciones.php';
$conexion = iniciarPeticion('GET');
try {
    $conexion->beginTransaction();
    $rutas = consultar($conexion, 'SELECT origen, destino FROM Rutas WHERE activa = 1 ORDER BY origen, destino')->fetchAll();
    $viajes = listarViajes($conexion);
    $conexion->commit();
    responder(['viajes' => $viajes, 'rutas' => $rutas]);
} catch (Exception $error) {
    errorServidor($conexion, $error);
}
