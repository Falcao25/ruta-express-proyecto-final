<?php
require_once __DIR__ . '/funciones.php';
require_once __DIR__ . '/autenticacion.php';
$conexion = iniciarPeticion('GET');
try {
    $usuario = exigirPersonal($conexion);
    responder(['reservas' => obtenerReservas($conexion, '', [], $usuario['rol'] === 'Administrador')]);
} catch (Exception $error) {
    errorServidor($conexion, $error);
}
