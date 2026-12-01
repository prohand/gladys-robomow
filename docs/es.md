# Robomow

Controle sus robots cortacésped Robomow desde Gladys: nivel de batería, actividad (cortando, volviendo a la base, cargando…), motivo de la última parada, iniciar y detener el corte, volver a la base.

La integración pasa por la **nube de Robomow**, la de la aplicación móvil Robomow: el cortacésped debe estar conectado a ella (módulo Wi-Fi o celular) y vinculado a su cuenta. No existe acceso local.

> Integración no oficial: Robomow no publica documentación de su API. Se basa en lo que hace la aplicación móvil, como las integraciones de Home Assistant de la comunidad, y puede dejar de funcionar si Robomow cambia su servicio.

## Instalación

1. En Gladys, abra **Integraciones** y luego la tienda de integraciones externas.
2. Busque **Robomow** y haga clic en **Instalar**.
3. Espere a que arranque el contenedor: la integración aparece en la lista.

## Configuración

En la pestaña **Configuración** de la integración:

- **Correo electrónico** y **Contraseña**: los de su cuenta de la aplicación Robomow;
- **Intervalo de actualización**: frecuencia de lectura de cada cortacésped, en segundos (300 por defecto, 60 como mínimo).

Guarde y luego haga clic en **Probar la conexión**: la integración inicia sesión en la nube de Robomow y enumera los cortacéspedes de la cuenta. El estado de la conexión aparece en la parte superior de la pantalla.

La contraseña se queda en su Gladys y solo se envía al servicio de autenticación de Robomow.

## Añadir los cortacéspedes

Abra la pestaña **Descubrimiento**: cada cortacésped de la cuenta aparece con el nombre dado en la aplicación. Haga clic en **Añadir**. Cada cortacésped ofrece:

| Función                 | Descripción                                                                                                                                              |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Batería                 | Nivel de batería, en %                                                                                                                                   |
| Corte                   | Interruptor: encendido inicia el corte, apagado detiene el cortacésped                                                                                   |
| Volver a la base        | Botón: envía el cortacésped de vuelta a su base de carga                                                                                                 |
| Actividad               | `idle` (inactivo), `charging` (cargando), `docked` (en su base), `returning` (volviendo), `mowing` (cortando), `edge_mowing` (borde), `error`, `paused`… |
| Último motivo de parada | `none`, `stuck` (atascado / avería), `low_battery` (batería baja), `manual_stop` (parada manual), `no_wire_signal` (sin señal del cable), `other`        |

Una orden se muestra de inmediato; la lectura siguiente, adelantada al minuto siguiente, confirma lo que hace realmente el cortacésped.

Si la aplicación móvil Robomow está abierta, puede ocupar la sesión del cortacésped: las órdenes se rechazan entonces. Cierre la aplicación y vuelva a intentarlo.

## Escenas y paneles

### Disparadores

- **Actividad del cortacésped cambiada**: el cortacésped cambió de actividad (empezó a cortar, volvió a su base, se detuvo…). Filtre por cortacésped, actividad nueva y actividad anterior. Variables: `state`, `previous_state`, `battery`.
- **Problema del cortacésped**: el cortacésped está atascado, perdió la señal del cable, informa de un fallo del sistema o de un error. Filtre por cortacésped y tipo de problema. Variables: `reason`, `code`, `state`, `battery`.
- **Nube de Robomow inaccesible**: ya no se pueden leer los cortacéspedes (cuenta rechazada o nube inaccesible). Variable: `reason` (`authentication` o `network`).

Los disparadores se emiten en las lecturas periódicas, por lo tanto con como mucho un intervalo de actualización de retraso.

### Acciones

- **Iniciar el corte**, **Detener el cortacésped**, **Volver a la base**: envían la orden al cortacésped elegido (campo vacío = el único cortacésped de la cuenta). Salida: `sent`.
- **Leer el estado del cortacésped**: lee el cortacésped ahora. Salidas: `state`, `mowing`, `battery`, `stop_reason`, utilizables en las acciones siguientes (por ejemplo: cortar solo si la batería supera el 80 %).

Ejemplo: «todos los días a las 10, si no llueve, iniciar el corte»; «si el cortacésped está atascado, enviarme un mensaje».

### Widget

El widget **Cortacésped Robomow** muestra la batería, la actividad, el motivo de la última parada y el próximo corte programado, con los botones **Cortar**, **Parar** y **Volver a base**. Elija el cortacésped en sus ajustes si la cuenta tiene varios.

## Ayuda

¿Una pregunta o un problema? Pregunte en el [foro de la comunidad Gladys](https://community.gladysassistant.com) o abra una issue en el [repositorio de GitHub](https://github.com/prohand/gladys-robomow/issues).
