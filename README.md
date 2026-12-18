# Comparador de texto · Adorable Puente

Herramienta estática en español para comparar dos versiones de texto o código. Interfaz propia con la identidad visual de Adorable Puente: azul marino, coral, crema y verde menta. HTML, CSS y JavaScript nativos, sin dependencias de ejecución, backend, cuentas ni compilación.

## Cómo usarlo

Abrí `index.html` en un navegador moderno o serví el directorio con cualquier servidor estático, por ejemplo `python3 -m http.server 8000`.

1. Escribí, pegá o arrastrá un archivo de texto UTF-8 a cada panel.
2. Elegí la precisión (inteligente, caracteres, palabras o líneas) y las reglas opcionales.
3. Presioná **Comparar textos** (o `Ctrl/⌘ + Enter`). Podés comparar con un lado vacío.
4. Inspeccioná las diferencias resaltadas en coral/rojo (eliminaciones) y menta/verde (agregados). Las modificaciones muestran los fragmentos concretos dentro de cada línea.

Las vistas lateral y unificada incluyen números de línea, resumen de cambios, navegación por bloques, filtro de líneas sin cambios, caracteres invisibles y ajuste de líneas largas. En pantallas pequeñas la vista unificada es inicial. También podés intercambiar textos, cambiar el tema, copiar el informe o descargarlo como `.txt`. La comparación se actualiza al editar después del primer resultado, salvo que desactives esa opción.

## Privacidad

La comparación se ejecuta íntegramente en el navegador: los textos no se envían ni se persisten. Solo se puede guardar la preferencia de tema en `localStorage`. No se cargan fuentes, scripts ni recursos externos. El enlace a GitHub es una navegación voluntaria. No se utiliza `innerHTML` para representar textos del usuario.

## Precisión y límites

- El motor aplica Myers para alinear secuencias de líneas y resalta fragmentos según el modo elegido. Las zonas modificadas se alinean con una heurística de similitud; cuando hay líneas repetidas o cambios ambiguos se puede obtener más de una alineación válida.
- El modo inteligente usa granularidad de grafemas (caracteres percibidos; `Intl.Segmenter` cuando está disponible) en líneas de hasta 1.200 unidades UTF-16, y palabras en líneas más largas. En modo carácter, una línea de más de 30.000 unidades UTF-16 utiliza palabras como protección y muestra un aviso.
- Las opciones permiten ignorar mayúsculas y espacios/tabulaciones. Las líneas equivalentes pero no idénticas se señalan con `≈`.
- Límite por lado: 500.000 unidades UTF-16 y 10.000 líneas. Si el algoritmo excede el presupuesto de trabajo o un bloque de reemplazos es muy grande, utiliza anclas únicas y/o alineamiento simplificado. No descarta contenido y muestra una advertencia de que el resultado puede no ser mínimo.
- El editor HTML normaliza los saltos CRLF/CR a LF; se detectan líneas vacías y saltos finales, pero no se distingue el tipo original de fin de línea de los archivos. Se leen archivos UTF-8, no PDF, Word ni binarios.
- El informe `.txt` es legible para personas, no un parche Git aplicable. El portapapeles requiere permisos del navegador y un contexto admitido (HTTPS/localhost según navegador).

## Estructura

- `index.html`: interfaz y estructura semántica.
- `styles.css`: diseño responsive, temas claro y oscuro.
- `diff.js`: motor de diferencias reutilizable e independiente del DOM.
- `script.js`: eventos, lectura local, renderización, navegación y exportación.
- `favicon.svg`: icono original de la herramienta.
- `tests/diff.test.js`: pruebas automatizadas del motor.

## Pruebas

Con Node.js 20 o posterior, sin instalar paquetes:

```bash
node --check diff.js
node --check script.js
node --test tests/diff.test.js
```

Para publicar en GitHub Pages, seleccionar la rama `main` y la carpeta raíz (`/`) como origen de publicación. No se necesita proceso de build.

## Flujo de desarrollo

- `main`: versión publicada en GitHub Pages; se integra desde `develop` mediante Pull Request.
- `develop`: rama de integración; los cambios se preparan en ramas `feature/*` o `fix/*` y se incorporan mediante Pull Request.
- No realizar pushes directos, force push ni eliminar las ramas permanentes.
- El workflow `CI` ejecuta verificaciones de sintaxis y las pruebas de Node.js 24 en Pull Requests hacia ambas ramas y en pushes a las ramas permanentes. No instala dependencias de la aplicación.
- Las fusiones las realiza el propietario del repositorio después de validar el CI; no se requieren aprobaciones de terceros mientras haya un único desarrollador.
