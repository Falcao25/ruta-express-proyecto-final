<?php
if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit;
}
require_once dirname(__DIR__) . '/api/conexion.php';

$usuario = $argv[1] ?? '';
if (!preg_match('/^[A-Za-z0-9][A-Za-z0-9_.-]{2,49}$/', $usuario)) {
    fwrite(STDERR, "Uso: php database/crear-asesor.php usuario_asesor" . PHP_EOL);
    exit(1);
}
try {
    $conexion = conectar();
    $clave = bin2hex(random_bytes(12));
    consultar($conexion, "INSERT INTO Usuarios (username, password, rol) VALUES (?, ?, 'Asesor')",
        [$usuario, password_hash($clave, PASSWORD_DEFAULT)]);
    echo "Usuario: $usuario" . PHP_EOL;
    echo "Contraseña: $clave" . PHP_EOL;
} catch (PDOException $error) {
    $mensaje = ($error->errorInfo[1] ?? 0) === 1062 ? 'El nombre de usuario ya existe.' : 'No se pudo crear la cuenta. Revisa la conexión a la base.';
    fwrite(STDERR, $mensaje . PHP_EOL);
    exit(1);
}
