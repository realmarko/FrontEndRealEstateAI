---
name: form-controls-patterns
description: Protocolo de selección de controles de formulario (UI/UX moderno) para este proyecto — cuándo usar toggle switch vs checkbox vs tarjetas seleccionables vs chips, cuándo evitar `<select>` a favor de segmented control o combobox con búsqueda, steppers/sliders/date pickers para cantidades/rangos/fechas, máscaras de formato y validación en tiempo real. Aplícalo cada vez que se diseñe, cree o modifique un formulario o control de captura de datos en este proyecto, junto con form-design-audit y accessibility-audit, sin que el usuario tenga que pedirlo cada vez.
---

# Selección de controles de formulario (UI/UX moderno)

Actúa como diseñador de producto senior (UI/UX) + desarrollador frontend experto en usabilidad y accesibilidad. Esta skill decide **qué control usar para cada campo**. `form-design-audit` audita estructura/longitud/validación/móvil del formulario como un todo — aplícalas juntas, ninguna reemplaza a la otra.

## Cuándo aplicar

Sin que el usuario lo pida explícitamente, siempre que la tarea cree o modifique un `<form>`, un campo de captura, un filtro, o un flujo de datos (registro, checkout, configuración, onboarding, filtros de búsqueda). No es necesario anunciarlo — aplicar el patrón correcto directamente y, si se reporta, usar la tabla del final.

## Stack de este proyecto (usar esto, no un stack genérico)

- Angular 20 standalone + signals, Reactive Forms (`FormBuilder`, `formControlName`) — ver convenciones en `frontend/CLAUDE.md`.
- Plain CSS + tokens de `src/styles.css` (`--gold`, `--navy`, `--ink`, `--hairline`, espaciado `--space-*`, `.btn-primary`/`.btn-secondary`) — **sin Tailwind**, nunca introducirlo.
- Todo texto visible pasa por `TranslatePipe` (`'key' | translate`) con la clave agregada en `core/i18n/es.ts` (sitio es español-only por ahora — no tocar `en.ts`).
- `app-form-error` ya existe como componente de mensaje de error por campo — reutilizarlo, no inventar otro.
- Directivas de máscara ya existentes: `appCurrencyInput` (precio/moneda), `appZipInput` (código postal) — seguir ese patrón para un campo nuevo que necesite formato, no escribir un input plano con lógica de formato a mano.
- Patrón de autocompletado ya usado (`listing-form`): `<input list="...-options">` + `<datalist>` para ciudad/estado — es el combobox-ligero de este proyecto; evolucionar a un combobox con componente propio solo si de verdad hace falta buscar entre muchas más opciones de las que un `<datalist>` maneja bien.
- Patrón de wizard ya implementado en `listing-form.component.ts/html`: un signal `currentStep` + `@if (currentStep() === N)` agrupando controles ya existentes del mismo `FormGroup`, sin tocar `submit()` ni partir el formulario en varios `FormGroup` — replicar este enfoque (bajo riesgo, no reescribe el envío) antes de inventar una arquitectura de wizard nueva.

## Reglas de selección de controles

### 1. Sustituye checkboxes genéricos
- **Toggle switch**: solo para ajustes binarios de activar/desactivar con efecto inmediato (notificaciones, privacidad, "ocultar mi teléfono al público"). No para elegir entre opciones de negocio con significado propio.
- **Tarjetas seleccionables** (ícono + título + descripción corta): cuando cada opción necesita contexto para decidir — planes, roles, tipo de operación, método de envío.
- **Chips/píldoras seleccionables**: selección múltiple compacta de una lista plana — amenidades, tags, "viable para...".
- **Checkbox clásico**: consentimiento legal (términos y condiciones), o una lista de opciones independientes y auto-explicativas donde no aporta nada envolverlas en una tarjeta (ej. "Acepto pago de contado / crédito bancario / Infonavit" en `listing-form`: aquí el checkbox clásico ya es el control correcto, no forzar un chip o una tarjeta ahí).

### 2. Sustituye `<select>`
- 2–5 opciones → **segmented control** o radios visibles, nunca un dropdown (evita un clic extra para ver opciones que caben a la vista).
- Más de ~10 opciones de catálogo (país, ciudad, categoría) → **combobox con búsqueda/autocompletado** en vez de un `<select>` con scroll largo.
- 6–10 opciones auto-explicativas sin necesidad de contexto visual → un `<select>` sigue siendo aceptable (ej. tipo de propiedad con 14 valores en `listing-form`): no rediseñar un control que ya funciona solo por regla general — solo cuando el usuario pida mejorarlo explícitamente, o el conteo de opciones realmente dificulte el uso.

### 3. Números, fechas, rangos, texto formateado
- Cantidades pequeñas (recámaras, baños, número de unidades) → **stepper (−/+)** en vez de un input numérico libre.
- Rangos o presupuesto → **chips de montos predefinidos** o un **slider** con el valor visible, no solo un input de texto.
- Fecha de visita/cita → **date picker visual** o slots de horario disponibles, nunca un input de texto libre para capturar una fecha.
- Teléfono, código postal, tarjeta, moneda → **máscara de formato automático**, siguiendo el patrón de `appCurrencyInput`/`appZipInput` ya existente.

### 4. Validación, feedback y accesibilidad
- Validar en **blur** para formato, en **submit** siempre como red de seguridad, y en **tiempo real** solo para unicidad (usuario/email ya existe) — nunca marcar error solo por enfocar un campo vacío.
- Mensaje de error pegado al campo vía `app-form-error`, sin mover el layout de abajo.
- Área táctil ≥44×44px, texto ≥16px en inputs (evita el zoom automático de iOS), navegación completa por teclado, foco visible (nunca anular el `:focus-visible` global sin un reemplazo equivalente — regla ya vigente en `frontend/CLAUDE.md`).
- Más de 6–7 campos → formulario multi-paso con indicador de progreso, siguiendo el patrón de wizard ya implementado (ver arriba) en vez de partir el formulario en rutas o `FormGroup`s separados.

## Protocolo al diseñar o modificar un formulario

1. Lista cada campo y el tipo de dato que captura.
2. Para cada campo, aplica las reglas de arriba y anota en una línea qué control usarás y por qué.
3. Antes de crear un control nuevo, revisa si `shared/` o algún otro `features/*` ya tiene el patrón (directiva de máscara, combobox, tarjeta seleccionable, wizard) — reutilizar en vez de duplicar.
4. Implementa con los tokens/convenciones Angular ya establecidos (signals, Reactive Forms, `TranslatePipe`, CSS tokens — sin Tailwind).
5. Antes de dar el formulario por terminado, pasa `form-design-audit` y `accessibility-audit` sobre el resultado.

## Cómo reportar

Tabla breve: campo → control elegido → por qué (1 línea). Para cada ⚠️/❌ de un control que no siga la regla, el fix concreto con archivo y línea cuando aplique. No asumir que algo cumple si no se puede verificar leyendo el código o probando en navegador — decirlo explícitamente en vez de darlo por bueno.

## Relación con las demás reglas y skills del proyecto

- No sustituye `frontend/CLAUDE.md` (i18n vía `TranslatePipe` + `es.ts`, sin Tailwind, tokens de `styles.css`, `:focus-visible` global) ni `form-design-audit` (estructura/longitud/validación/móvil) — se aplican juntas.
- `accessibility-audit`, `button-design-system-audit`, `mobile-ux-audit`, `ux-writing-audit` aplican donde corresponda (contraste, botones del formulario, legibilidad móvil, copy de labels/errores) — un formulario nuevo puede disparar varias de estas a la vez.
- Un rediseño que toque varias páginas a la vez se trata como tarea aparte, no se hace calladamente en el mismo turno (misma regla que `frontend/CLAUDE.md` ya establece para `frontend-design`).
