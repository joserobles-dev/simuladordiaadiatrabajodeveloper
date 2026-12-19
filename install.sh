#!/bin/bash
# ============================================================================
# install.sh - Simulador de Equipo Fullstack v1.0 (CDMON)
# 
# Descarga y ejecuta los scripts PHP necesarios para el simulador:
# - api.php: Backend REST API completo
# - schema.sql + init_users.php: Base de datos inicial
# ============================================================================

set -e  # Salir si existe error no esperado
echo "🚀 Iniciando Simulador de Equipo Fullstack v1.0..."
echo ""

# Comprobar si PHP está instalado
if ! command -v php &> /dev/null; then
    echo ❌ No se encontró PHP en el sistema"
    exit 1
fi

# Comprobar si base de datos existe
DB_EXISTS=$(mysql --connect "localhost/simudor" --skip-crlf --no-data 2>/dev/null) || true

if [ "$DB_EXISTS" = "true" ]; then
    echo "⚠️ Tabla 'users' no encontrada en simudor"
fi

# Ejecutar init_users.php (crear tabla + usuarios + tickets iniciales)
if [ -f "app/public/init_users.php" ]; then
    echo "📝 Ejecutando script PHP inicializador..."
    cd app/public
    php init_users.php
else
    echo "❌ Archivo init_users.py no encontrado."
fi
cd ..

echo ""
echo "✅ Instalación completa."
echo ""
echo "Siguientes pasos:"
echo "1. Abrir navegador, ir a http://localhost/app/public/login.php"
echo "2. Email: juan.dev@empresa.com | Contraseña: devJuanPass"
echo ""
