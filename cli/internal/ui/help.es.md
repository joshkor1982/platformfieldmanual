## Buscar

Pulsa `s` y prueba «disco lleno», «reiniciar deployment» o «deshacer el último commit». Los manuales y parte de los avisos están en inglés. Si no encuentras lo que buscas, prueba con palabras clave en inglés.

| Tecla | Acción |
| --- | --- |
| `s` | Buscar en toda la biblioteca |
| `/` | Filtrar la lista o buscar en la página abierta |
| `:` | Ir a un destino por su nombre. `tab` lo completa |
| `1` `2` `3` | Manuales, comandos y temas |
| `4` | Problemas y soluciones. Pulsa `/` y escribe el síntoma |
| `5` | Utilidades. Pulsa `r` para revisar la instalación |
| `0` | Volver al inicio |
| `L` | Elegir el idioma con ↑↓ y guardarlo con `enter` |

Los resultados más cercanos aparecen primero. Pulsa `enter` para terminar de escribir y otra vez para abrir un resultado. Durante la edición, `esc` recupera la búsqueda anterior. Si el filtro no encuentra coincidencias en Comandos o Problemas, verás resultados similares.

## Desplazarse

| Tecla | Acción |
| --- | --- |
| `↑` `↓` o `k` `j` | Moverse una fila |
| `ctrl+b` `ctrl+f` o `pgup` `pgdn` | Moverse una página |
| `g` `G` | Ir al principio o al final |
| `enter` | Abrir la selección |
| `esc` | Quitar el filtro y, al pulsarla de nuevo, volver |
| `q` | Volver o salir desde el inicio |

## Usar un comando

| Tecla | Acción |
| --- | --- |
| `c` | Copiar el comando seleccionado |
| `r` | Rellenar los campos y revisar el comando antes de ejecutarlo |
| `a` | Alternar entre los comandos habituales y la lista completa |
| `x` | Ver todos los comandos del manual seleccionado |

El signo `!` indica una advertencia. Léela debajo de la lista antes de continuar. Sustituye cada campo entre ángulos, como `<namespace>`, por un solo valor.

Puedes añadir espacios o sintaxis del intérprete al revisar la línea completa. Comprueba el comando y el directorio. Si hay una advertencia o has editado la línea, debes escribir `yes` a mano. Pulsa `esc` para cancelar.

Cada comando se ejecuta en su propio intérprete. Para conservar el efecto de `cd` o `export`, copia el comando y ejecútalo en tu terminal.

## Trabajar mientras lees

En macOS y Linux, pulsa `F2` o `Ctrl+G` para abrir una terminal debajo del manual. `enter` ejecuta el comando de inmediato con tus permisos. Usa el mismo atajo para seguir leyendo mientras se ejecuta. La terminal conserva el directorio, las variables y la salida. `Ctrl+C` interrumpe el comando y `exit` cierra la terminal.

En cualquier sistema, pulsa `R` o escribe `:run echo hello` para ejecutar un solo comando. Revisa el comando y el directorio, pulsa `enter` y confirma con `yes` y `enter`. Pulsa `esc` para cancelar. Al terminar, pulsa `enter` para volver.

## Leer un manual

| Tecla | Acción |
| --- | --- |
| `tab` `shift+tab` | Seleccionar el comando siguiente o anterior. Usa `c` para copiarlo o `r` para revisarlo y ejecutarlo |
| `]` `[` | Ir a la sección siguiente o anterior |
| `i` | Ver el índice |
| `l` | Ver los enlaces a otros manuales |
| `n` `N` | Ir a la coincidencia siguiente o anterior tras buscar con `/` |

## Ir a un destino

| Escribe | Resultado |
| --- | --- |
| `:kubernetes` | Abre el manual de Kubernetes. También sirve `:k8s` |
| `:kubernetes logs` | Busca logs en los comandos de Kubernetes |
| `:commands rollout` | Busca rollout en los comandos habituales |
| `:all rollout` | Busca rollout en todos los comandos |
| `:problems pending` | Busca pending en la lista de problemas |
| `:tools yaml` | Busca herramientas relacionadas con YAML |
| `:theme light` | Activa el tema claro. Usa `dark` para el oscuro o `auto` para seguir el tema de la terminal |
| `:lang es` | Guarda el español como idioma de la interfaz |
| `:quit` | Sale del programa |

Pulsa `t` para cambiar de tema. Pulsa `L` para elegir otro idioma. Ambas preferencias se guardan. Si solo quieres cambiar el idioma de la sesión actual, arranca con `pfm --lang es`.

## Desde la terminal

```text
pfm --lang es kubernetes
pfm --lang es search disco lleno
pfm --lang es commands reiniciar deployment
pfm --lang es problems x509
pfm --lang es tools yaml
pfm --lang es show helm | less
```
