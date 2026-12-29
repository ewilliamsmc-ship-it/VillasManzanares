# Villas Manzanares: guía de diseño

## Identidad
Aplicación vecinal cercana y clara. Lema: "Unidos cuidamos nuestro hogar". Valores: seguridad, compromiso, comunidad.

## Color
Tomados de `images/logo.png`.

| Token | Hex | Uso |
| --- | --- | --- |
| `brand-green` | `#0B5019` | Barra superior, acción principal, acceso autorizado |
| `brand-green-light` | `#E8F3EA` | Fondos de estados positivos |
| `brand-red` | `#C00A0E` | Marca, alertas, revocar, acceso denegado |
| `brand-red-light` | `#FCEBEB` | Fondos de estados negativos |
| `ink` | `#1A1A1A` | Texto |
| `surface` | `#FFFFFF` | Tarjetas |
| `background` | `#EBE9E3` | Fondo de la aplicación |

El estado de un pase nunca se comunica solo con color: siempre lleva texto e icono.

## Tipografía
Fuente del sistema (`system-ui`). Texto base de 16 px como mínimo. Títulos en negrita.

## Logo
`images/logo.png` sobre fondo claro, sin deformar ni recolorear.

## Componentes
- Diseño mobile-first desde 360 px de ancho.
- Botones y controles táctiles de 48 px de alto como mínimo.
- Tarjetas con esquinas redondeadas (12 px), borde y sombra, para distinguirlas del fondo.
- Controles de Angular Material; campos y botones secundarios con fondo blanco y borde visible.
- Resultado del escaneo a pantalla completa, legible a un metro y bajo sol.

## Idioma
Español de México. Fechas y horas en `America/Mexico_City`.
