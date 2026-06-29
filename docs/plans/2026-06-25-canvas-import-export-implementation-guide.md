# Guía de Implementación: Exportación, Importación y Refinamiento con IA del Canvas de Reportes

Esta guía detalla cómo aterrizar la idea de exportar e importar el JSON del canvas en el módulo de reportes (`@ga10/web`), cómo visualizarlo de forma interactiva en tiempo real sin necesidad de generar HTML en el servidor, y cómo utilizar el asistente de IA para realizar modificaciones dinámicas sobre el JSON importado.

---

## 1. Exportación e Importación del JSON del Canvas

El estado completo del diseño del canvas en Gallium se define mediante la interfaz `CanvasState` (declarada en `@ga10/shared`). Para permitir que los usuarios guarden su trabajo localmente o lo transfieran a otra plantilla, implementamos un flujo de exportación/importación directa.

### A. Exportar el JSON del Canvas
En la barra de herramientas del diseñador (`DesignerToolbar`), añadimos un botón de "Exportar JSON" que genera un archivo descargable con el estado actual del canvas y sus orígenes de datos asociados.

**Código de ejemplo conceptual:**
```typescript
function exportCanvasJson(canvasState: CanvasState, datasources: Datasource[], templateName: string) {
  const exportPayload = {
    generator: "Gallium Reports Canvas",
    version: "2.0",
    exportedAt: new Date().toISOString(),
    templateName,
    canvasState,
    datasources
  };

  const blob = new Blob([JSON.stringify(exportPayload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${templateName.toLowerCase().replace(/\s+/g, '_')}_canvas.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
```

### B. Importar el JSON del Canvas
Añadimos una acción de "Importar JSON" (dentro de un modal o en el menú lateral). Este botón abre un selector de archivos, lee el archivo JSON cargado, valida su estructura contra el esquema `CanvasState`, y actualiza el estado de React del diseñador.

**Código de ejemplo conceptual:**
```typescript
function importCanvasJson(file: File, onApply: (canvas: CanvasState, datasources: Datasource[]) => void) {
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const parsed = JSON.parse(e.target?.result as string);
      
      // Validación básica de esquema
      if (!parsed.canvasState || !parsed.canvasState.pages) {
        throw new Error("El archivo no contiene un CanvasState de Gallium válido.");
      }
      
      onApply(parsed.canvasState, parsed.datasources ?? []);
    } catch (err) {
      console.error("Error al importar el JSON:", err);
      // Mostrar alerta o toast de error al usuario
    }
  };
  reader.readAsText(file);
}
```

---

## 2. Renderizado del JSON sin Generación de HTML (Live Preview)

Para poder visualizar el preview del reporte instantáneamente y sin sobrecargar el servidor (es decir, sin requerir una conversión a PDF o HTML estático en backend):

* **Aprovechar `LivePreviewPanel.tsx`**: Gallium ya cuenta con un componente cliente de vista previa interactiva en `apps/web/src/components/reports/designer/preview/LivePreviewPanel.tsx`.
* **Cómo funciona**: Toma el objeto `canvasState` en memoria y, para cada elemento (textos, tablas, gráficos, firmas), invoca el `ElementRenderer`.
* **Datos Simulados (Mock Data)**: El visualizador lee la configuración de los `datasources` definidos en el JSON. Si el datasource tiene datos estáticos o `sampleData`, los inyecta en caliente en la UI de React.
* **Beneficio**: Permite mostrar cambios de forma reactiva en el cliente a medida que la IA modifica el JSON, sin latencia de red ni llamadas adicionales de renderizado a nivel de servidor.

---

## 3. Integración con el Copilot de IA para Refinamiento

El usuario desea que al importar un JSON, el asistente de IA muestre una vista previa y permita aplicar modificaciones en base a prompts.

Actualmente, `AiAssistantDrawer.tsx` y su backend `/api/reports/designer/copilot` implementan la lógica de refinamiento:

```
[Usuario sube JSON] ──> [Se carga en el canvas local]
                              │
                              ▼
                     [LivePreviewPanel muestra el diseño]
                              │
                              ▼
[Usuario describe cambio: "Pon los títulos en azul y añade una tabla"]
                              │
                              ▼
                   [/api/reports/designer/copilot]
                              │
                              ▼
[IA devuelve nuevo CanvasState] ──> [AiActionProposal muestra los cambios (Diff/Propuesta)]
                                                 │
                                                 ▼
                                        [Usuario Acepta]
                                                 │
                                                 ▼
                                     [El canvas se actualiza]
```

### Flujo UI del Menú Copilot IA sobre JSON Importado:
1. **Pestaña Importar JSON en el Asistente**: Podemos habilitar un área de arrastrar y soltar (dropzone) para archivos `.json` en `AiAssistantDrawer` en lugar de solo PDFs/Imágenes.
2. **Preview Lateral de Propuestas**: Cuando el usuario escribe instrucciones para el JSON importado (ej. *"Cambia la orientación a horizontal"* o *"Aumenta el margen de la página"*), la IA procesa el comando a través del endpoint Copilot, y se muestra un panel interactivo (`AiActionProposal`) con los cambios sugeridos.
3. **Control de Aplicación**: El diseñador puede previsualizar los cambios de forma interactiva en la vista previa del canvas antes de guardarlos definitivamente en la base de datos (`saveCanvas`).

---

## Recomendaciones para la Arquitectura de Datos de la IA
Al enviarle comandos al Copilot para modificar el JSON del Canvas:
* El payload enviado al prompt de IA incluye el `canvasState` actual de forma compacta.
* La IA devuelve un JSON con las modificaciones específicas (e.g. adición de elementos, reposicionamiento, o cambios tipográficos).
* El editor del canvas ejecuta un `dispatch` con los cambios de la IA y actualiza la pantalla del usuario al instante.
