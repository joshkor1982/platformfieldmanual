---
title: "Manual de la CLI de PFM"
description: "Instala pfm, elige el español, consulta la biblioteca sin conexión y aprende a revisar comandos y a obtener resultados en JSON desde la terminal."
sidebar:
  label: "PFM CLI"
  order: 138
---

Con `pfm` puedes consultar Platform Field Manual desde la terminal, incluso en un servidor sin acceso a internet. Si te quedas sin espacio en disco, por ejemplo, puedes buscar el síntoma, abrir la explicación y copiar el comando de diagnóstico.

[Descarga la CLI](/es/cli/) o [explora la biblioteca](/es/library/). Esta guía en español está disponible en la web. El [PDF](/field-manuals/pfm_cli.pdf), el [EPUB](/field-manuals/epub/pfm_cli.epub) y los manuales incluidos en el ejecutable están en inglés.

## Instalar pfm

En la [página de descargas](/es/cli/#download), elige el archivo que corresponda a tu equipo. Si tienes dudas, ejecuta `uname -m` en macOS o Linux.

| Equipo | Archivo |
| --- | --- |
| Mac con chip de Apple | `pfm-macos-arm64.tar.gz` |
| Mac con procesador Intel | `pfm-macos-intel.tar.gz` |
| Linux x86-64 | `pfm-linux-amd64.tar.gz` |
| Linux ARM de 64 bits | `pfm-linux-arm64.tar.gz` |
| Windows x86-64 | `pfm-windows-amd64.zip` |

Para llevar la biblioteca a un equipo sin conexión, copia también el archivo `pfm-checksums.txt` de la [misma edición](https://github.com/joshkor1982/platformfieldmanual/releases/latest). Compara la suma SHA-256 del archivo descargado con la de la línea que lleva su nombre.

En Linux x86-64 puedes comprobar el archivo y extraerlo así. Si la suma no coincide, detente y revisa la descarga.

```bash
sha256sum pfm-linux-amd64.tar.gz
```

```bash
tar -xzf pfm-linux-amd64.tar.gz
./pfm --version
./pfm --lang es
```

En macOS, usa `shasum -a 256` para comprobar la suma y sustituye el nombre del archivo en el comando de extracción. Si quieres ejecutar `pfm` desde cualquier carpeta, mueve el ejecutable a un directorio de tu `PATH`.

En Windows, descomprime el ZIP y abre la carpeta en Windows Terminal. En PowerShell ejecuta `.\pfm.exe --lang es`. Muchos ejemplos de la biblioteca usan Bash. Comprueba qué intérprete tienes disponible antes de ejecutarlos.

## Elegir el idioma y el tema

La opción `--lang es` solo se aplica a la ejecución actual. Para guardar el español como idioma de la interfaz, pulsa `L` mayúscula, selecciona «Español» con las flechas y pulsa `enter`. También puedes escribir `:lang es` dentro de la aplicación.

El idioma se aplica a la navegación, la ayuda y los avisos disponibles. Algunos avisos específicos de los manuales se muestran en inglés. Los comandos conservan su sintaxis original.

Pulsa `t` para cambiar entre los temas claro, oscuro y automático. Si solo quieres cambiar el tema durante una sesión, usa `pfm --theme dark`.

## Encontrar una solución

1. Abre `pfm`, pulsa `s` y escribe `disco lleno`. Los resultados cambian mientras escribes.
2. Pulsa `enter` para terminar la búsqueda. Usa las flechas para elegir el resultado que corresponda a tu sistema.
3. Pulsa `enter` de nuevo para leer la sección del manual. Con `esc` vuelves a la búsqueda.

También puedes empezar desde la terminal.

```bash
pfm --lang es disco lleno
pfm --lang es kubernetes
```

La búsqueda reconoce algunas frases en español, como «reiniciar deployment», «logs del pod» y «deshacer el último commit». Prueba palabras clave en inglés si necesitas una consulta más específica. Para investigar un error, pulsa `4`, después `/` y escribe el mensaje tal como aparece, por ejemplo `ImagePullBackOff`.

## Atajos de teclado

| Tecla | Acción |
| --- | --- |
| `0` | Volver al inicio |
| `1` `2` `3` | Ver manuales, comandos o temas |
| `4` `5` | Ver problemas o utilidades |
| `:` | Abrir un destino como `:k8s`. Pulsa `tab` para completar |
| `/` | Filtrar la lista o buscar en la página |
| `n` `N` | Ir a la coincidencia siguiente o anterior |
| `i` `l` | Consultar el índice o los enlaces del manual |
| `]` `[` | Saltar a la sección siguiente o anterior |
| `x` | Ver los comandos del manual |
| `a` | Alternar entre los comandos habituales y la lista completa |
| `?` | Abrir la ayuda |
| `esc` | Cancelar la edición, quitar el filtro o volver |
| `q` | Volver o salir desde la pantalla inicial |

## Copiar y ejecutar comandos

En un manual, pulsa `tab` para seleccionar un comando o `shift+tab` para volver al anterior. Pulsa `c` para copiarlo. Si prefieres ejecutarlo desde `pfm`, pulsa `r`.

1. Introduce un valor por campo, por ejemplo el nombre del espacio de nombres para `<namespace>`.
2. Revisa el comando completo, el directorio de trabajo y cualquier advertencia marcada con `!`. En esta pantalla puedes editar la línea y añadir espacios o comillas.
3. Pulsa `enter` para continuar. Si has modificado el comando o contiene una advertencia, escribe `yes` a mano y pulsa `enter`. Puedes cancelar con `esc` antes de ejecutarlo.

El comando se ejecuta en tu equipo con tus permisos y credenciales. Antes de usar `kubectl` o `helm`, comprueba el clúster activo con `kubectl config current-context`. Cada comando se ejecuta en un intérprete independiente. Para conservar el efecto de `cd` o `export`, copia el comando y ejecútalo en tu propia terminal.

Con `5` puedes consultar las herramientas disponibles sin conexión. Pulsa `r` para revisar la instalación propuesta para tu equipo. El instalador puede necesitar acceso a internet.

## Trabajar mientras lees

En macOS y Linux, pulsa `F2` o `Ctrl+G` para abrir una terminal debajo del manual. `enter` ejecuta el comando de inmediato con tus permisos. Usa el mismo atajo para seguir leyendo mientras se ejecuta. La terminal conserva el directorio, las variables y la salida. `Ctrl+C` interrumpe el comando y `exit` cierra la terminal.

En cualquier sistema, pulsa `R` o escribe `:run echo hello` para ejecutar un solo comando. Revisa el comando y el directorio, pulsa `enter` y confirma con `yes` y `enter`. Pulsa `esc` para cancelar. Al terminar, pulsa `enter` para volver.

## Consultar la biblioteca desde scripts

Los siguientes comandos muestran resultados y terminan. Puedes usarlos desde un script o un agente de programación sin abrir la interfaz interactiva.

```bash
pfm --lang es search disco lleno
pfm --lang es commands reiniciar deployment --json
pfm --lang es problems conexión rechazada
pfm tools yaml
pfm list
pfm contents kubernetes
pfm show kubernetes --section "Pod Stuck Terminating"
```

Por defecto, `search`, `commands` y `problems` muestran hasta 20 resultados. Añade `--all` para obtener el resto. Con `--json` puedes procesar la respuesta sin depender del idioma de la interfaz. Por ejemplo, con [jq](/es/docs/jq_yq/) puedes ver el primer resultado completo, incluidas sus advertencias.

```bash
pfm commands rollout restart --json | jq '.[0]'
```

El código de salida es `0` si hay resultados, `1` si no hay coincidencias y `2` si se produce un error. Revisa cualquier comando propuesto antes de ejecutarlo.

## Resolver problemas

- **La terminal no encuentra pfm.** Comprueba el `PATH` o usa `./pfm` desde la carpeta donde lo extrajiste.
- **No aparece la opción de idioma.** Consulta `pfm --help` y `pfm --version`. Si tu edición no admite `--lang`, descarga una que sí lo incluya.
- **La ventana es demasiado pequeña.** Amplíala para poder revisar el comando entero, el directorio y las advertencias.
- **Falla un comando.** Comprueba que la herramienta esté instalada y revisa sus permisos y su configuración. La biblioteca contiene ejemplos, pero las herramientas se instalan por separado.
