# DSH Next-Turn Ghost

[English](README.md) | [繁體中文](README.zh-TW.md) | [简体中文](README.zh-CN.md) | [日本語](README.ja.md) | [한국어](README.ko.md) | [Español](README.es.md)

**Versión 0.11.0** · MIT · Complemento Web/Desktop para DeepSeek Harness

El mismo modelo que responde añade al final una definición Markdown oculta con posibles mensajes siguientes; el compositor vacío los muestra como texto fantasma. Sin segunda inferencia, modelo auxiliar, clave API, telemetría ni endpoint externo.
- **Personalización local (v0.10):** aprende de elegir activamente un candidato de menor rango y de cada mensaje escrito y enviado, incluso sin texto fantasma. Solo guarda pesos y contadores numéricos agregados en localStorage, nunca texto original; menos de 3 señales no reordena. Ajustes permite ver y borrar lo aprendido.

## Funciones

- **Candidatos ordenados:** el modelo puede emitir 2–3 próximos pasos distintos separados por ` ⟂ ` (U+27C2). La tecla muestra `1/3`; `↑／↓` recorre las opciones. Los formatos antiguos de un candidato siguen funcionando.
- **Aceptar solo lo seleccionado:** `Tab` por defecto o `→` si se configura. Inserta el candidato actual como borrador editable; nunca envía automáticamente. `Esc` lo oculta; escribir lo tapa y borrar restaura.
- **Diversidad y utilidad:** el prompt pide acciones/actos de habla distintos, evita preguntas eco y confirmaciones vacías como primera opción, y prefiere menos candidatos antes que relleno parecido. El cliente filtra duplicados y casi duplicados léxicos.
- **Modo experimental `actionableOnly`:** muestra solo candidatos con vocabulario de acción; oculta confirmaciones, preguntas eco y observaciones no accionables. Si no queda ninguno, no se muestra fantasma. No es un clasificador semántico y puede ocultar preguntas útiles; desactivado por defecto.
- **Ajustes:** activado, longitud 20–300, visibilidad de la tecla, Tab/Right, solo accionables y restaurar valores.
- **Límites:** truncado seguro por puntos de código Unicode; el Host excluye subagentes/sesiones laterales/delegadas. Omitir salida estructurada es una instrucción del prompt, no una garantía del adaptador.
- **Privacidad:** la predicción forma parte del texto sin procesar del asistente y puede persistir en registros, exportaciones y copias de seguridad. No es un canal secreto.

## Instalación desde GitHub

1. Abre **Plugins → Discover → Add index source** en DeepSeek Harness.
2. Pega `https://github.com/ryan9611/dsh-next-turn-ghost`.
3. Abre **Settings → Next-Turn Ghost**.

Es un índice público propio de GitHub; no hay una inclusión predeterminada confirmada en dshmarket. No requiere publicación en npm. Los Releases incluyen archivos `.tgz` precompilados.

## Ajustes

| Ajuste | Clave | Por defecto | Nota |
| --- | --- | --- | --- |
| Activado | `enabled` | `true` | Al desactivarlo retira la instrucción y oculta el texto. |
| Longitud máxima | `maxPredictionChars` | `140` | Objetivo del modelo y límite duro de pantalla, 20–300. |
| Mostrar tecla | `showKeyHint` | `true` | Solo oculta la insignia; la tecla sigue funcionando. |
| Tecla de aceptación | `acceptKey` | `Tab` | `Tab` o `Right` →. |
| Solo candidatos accionables | `actionableOnly` | `false` | Filtro léxico experimental. |

Los valores volátiles se aplican en vivo. El teclado solo actúa con foco dentro del compositor editable, respetando composición IME y teclas modificadoras. Cambiar la instrucción del Host exige reiniciar DSH por completo; refrescar la interfaz solo recarga el cliente.

## Desarrollo

`npm test` incluye Markdown adversarial, tienda de nodos estable, integración React 19 + jsdom, IME y limpieza de historial. Consulta [CHANGELOG.md](CHANGELOG.md), [SECURITY.md](SECURITY.md) y [LICENSE](LICENSE).
