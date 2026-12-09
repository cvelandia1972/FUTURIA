@echo off
rem FUTURIA - Crea los modelos DETALLADOS de la Isla 01 (y su version ligera LOD1)
rem sin abrir la ventana de Blender. Doble clic en este archivo.
rem Debe estar en la misma carpeta que crear_modelos_isla01_detallado.py
setlocal
set "SCRIPT=%~dp0crear_modelos_isla01_detallado.py"
set "SALIDA=%~dp0isla01_modelos_detallados"

rem Si Blender esta en otra ruta, escribala aqui, por ejemplo:
rem set "BLENDER=D:\Programas\Blender\blender.exe"
if defined BLENDER goto correr
for /d %%D in ("%ProgramFiles%\Blender Foundation\Blender*") do if exist "%%D\blender.exe" set "BLENDER=%%D\blender.exe"
if not defined BLENDER (
  echo No encontre blender.exe en "%ProgramFiles%\Blender Foundation".
  echo Abra este archivo con el Bloc de notas y escriba la ruta en la linea "set BLENDER=".
  pause
  exit /b 1
)

:correr
echo Usando: %BLENDER%
echo Creando modelos en: %SALIDA%
echo (tarda menos de un minuto)
echo.
"%BLENDER%" --background --factory-startup --python "%SCRIPT%" -- --salida "%SALIDA%"
echo.
echo Listo. Revise %SALIDA%\reporte.txt
start "" "%SALIDA%"
pause
