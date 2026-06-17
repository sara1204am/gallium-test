# wiz-4-rest — REST API
<!-- [WIZ-EPIC] -->

> Requiere wiz-0-shell.

## Objetivo

Configurar un datasource REST API: URL + headers opcionales, fetch proxy del servidor (evita CORS), extracción automática de columnas del response, y preview.

## WizardStepRest.tsx

### Sub-step 1: URL y método

- Input URL (tipo `url`, required)
- Soporte para `{{params.nombre}}` en la URL (hint visible)
- Método HTTP: GET (default), POST
- Si POST: textarea Body JSON opcional

### Sub-step 2: Headers (opcional, colapsable)

- Tabla key-value dinámica
- Botón "+ Agregar header"
- Fila: `[key __________] [value __________] [x]`
- Pre-completar: `Content-Type: application/json` si método es POST

### Sub-step 3: Parámetros de URL (opcional, colapsable)

- Tabla key-value para query params
- Botón "+ Agregar parámetro"

### Sub-step 4: Fetch + Preview

- Botón "Probar conexión" → `POST /api/reports/wizard/rest-fetch`
- Estados: loading → success / error
- Si success:
  - Detecta si el response es array u objeto
  - Si objeto: busca la primera propiedad que sea array y la usa
  - Extrae columnas del primer elemento
  - Muestra DataPreview
  - Badge "N registros"
- Si error:
  - Muestra código HTTP + mensaje
  - No bloquea avanzar (permite continuar sin preview)

## Endpoint: POST /api/reports/wizard/rest-fetch

```ts
// Request:
{
  url: string;
  method: 'GET' | 'POST';
  headers?: Record<string, string>;
  params?: Record<string, string>;
  body?: string;
}
// Response:
{
  rows: Record<string, unknown>[];
  totalRows: number;
  columns: string[];
  rawResponse?: unknown;   // para debug
  error?: string;
  statusCode?: number;
}
```

Implementación:
- Validar URL (no IPs privadas — reutilizar la misma validación que DatasourceEditor)
- Timeout: 15 segundos
- Si el response es un objeto (no array): buscar recursivamente el primer array anidado
- Máx. 500 filas en preview

## Estado en WizardData

```ts
restConfig: {
  url: string;
  method: 'GET' | 'POST';
  headers?: Record<string, string>;
  params?: Record<string, string>;
  body?: string;
}
```
