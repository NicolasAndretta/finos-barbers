# Pase: los 4 planes en pesos, los 30 días gratis, la app de cada local y el rebrief

Rama `retoque/planes-en-pesos` (sale de `retoque/recordatorios`, que es el `main` publicado el
07/12). Migración `0026`. Decidido por Nico el 07/12/2026.

## Qué trae

- **Los 4 planes en pesos** (precio de lanzamiento): Individual $6.900 (1 profesional, lo mismo
  que el Básico) · Básico $13.900 (hasta 2) · Pro $23.900 (hasta 5) · Premium $59.900 (sin límite).
  - La página del producto **muestra los precios** (`PRODUCTO.mostrarPrecios`, prendido), en 4
    columnas en la compu, 2 en la tablet y 1 en el celu, con "Pagando el año, pagás 10 meses y
    usás 12".
  - La plataforma los muestra en pesos al activar y al cambiar de plan.
- **Los 30 días gratis:** al activar un local, `locales.gratis_hasta` queda en 30 días desde hoy.
  La plataforma lo dice en la lista ("gratis hasta el 06/01 · quedan 30 días") y en la ficha.
  El dueño no lo puede cambiar (la guardia de locales lo frena).
- **La app instalable de cada local** toma solo las páginas de su local (`scope: /roble`). Hasta
  acá tomaba todo el sitio: instalada una, los links a otros locales y a la página del producto se
  abrían adentro de ella.
- **El WhatsApp de cada local:** cargado como lo dice cualquiera ("11 2345 6789"), la página
  mostraba "+1123456789" y el botón abría un chat con un número de otro país. Ahora se guarda con
  el 549 adelante, y los que ya están guardados se arreglan al mostrarse (no hace falta migración).
- **El rebrief (opción C, elegida el 08/12):** la página del producto, el login y la plataforma
  pasan a blanco y negro: sin madera, sin vetas, titulares y logo de Retoque en Montserrat gruesa.
  También el ícono y la imagen que se ve al compartir el link. Retoque no tiene color propio: el
  color lo pone cada local. **Roble y los locales no cambian** (madera, Bevan, su acento).
- **Los arreglos del recorrido de Delfi (08/12):**
  - La portada de un local ofrece la tienda solo si tiene productos (una muestra nace en Premium,
    y antes llevaba a una tienda vacía).
  - En la ficha de una muestra, "Cómo se ve en cada plan" va arriba, pegado a "Para mostrarla", y
    aclara que no es el plan que se paga (ese se elige al activarla).
  - "Datos del local": el botón de guardar queda fijo abajo, siempre a la vista.
  - El panel en el celu: el encabezado entra en un renglón; la cuenta y "Cerrar sesión" van al pie
    del Menú.

## El pase (Nico, 10 min, desde la compu de casa)

Todo en Git Bash. El orden importa: la migración va **antes** de publicar.

### 0. La copia de seguridad

```
cd "C:/Users/Usuario/Desktop/ANDRETTA-UNIVERSO/desarrollo-web/finos-barbers"
node scripts/respaldar-base.mjs --env .env.produccion.local
```

Tiene que terminar diciendo dónde guardó la copia.

### 1. La migración 0026

```
node scripts/migrate.mjs --env .env.produccion.local --produccion supabase/migrations/0026_planes_en_pesos.sql
```

Tiene que terminar con `✓ Migración aplicada correctamente.` El código publicado hoy no lee nada de
lo nuevo: correrla antes no rompe nada. Se puede correr dos veces.

### 2. Comprobar (SQL Editor del proyecto de producción; solo mira)

```sql
select
  (select string_agg(codigo || ':' || precio_ars, ' ' order by orden) from public.planes) as planes,
  exists (select 1 from information_schema.columns
           where table_schema = 'public' and table_name = 'locales'
             and column_name = 'gratis_hasta') as gratis_hasta;
```

Tiene que dar `individual:6900 basico:13900 pro:23900 premium:59900` y `true`.

### 3. Publicar

```
git fetch origin
git push origin retoque/planes-en-pesos:main
```

Si `main` se movió, el push falla sin romper nada: avisar.

### 4. Revisar

- La página del producto (`/`), en el celu y en la compu: los 4 planes con su precio en pesos.
- `/plataforma` → una muestra → "Activar el local": los 4 planes en pesos. **No activar** una
  muestra de verdad para probar (borra lo de prueba).
- En el celu, desinstalar la app vieja "FB" y volver a instalar Roble desde `/roble`: abrir un
  link a la página del producto ya no la abre adentro de la app de Roble.
- `/roble`, abajo de todo: el WhatsApp se ve con el `+54 9` adelante y el botón abre el chat del
  número de Roble.
- El rebrief: `/` y `/login` en blanco y negro; `/roble` sigue en madera. Si el celu muestra la
  versión vieja, recargar (o abrir en una pestaña de incógnito).

## Si algo sale mal

Volver al `main` de antes (`7f0137e`), sin forzar:

```
git fetch origin
git checkout -b volver-07-12 7f0137e
git merge -s ours origin/main -m "Volver al codigo del 07/12"
git push origin volver-07-12:main
git checkout retoque/planes-en-pesos
```

La `0026` puede quedar: el código de antes no la usa (solo suma un plan, una columna de precio y
`gratis_hasta`).

## Verificado

- `npm run probar`: **20 pruebas, 931 controles, todo en verde** (los planes: los 4 en la tabla,
  los 30 días al activar, que el dueño no los cambie; el producto: los precios en pesos, ninguno en
  dólares; la plataforma: el WhatsApp cargado "11 2345 6789" se guarda con el 549 y el botón va al
  número argentino).
- Capturas de la sección de planes en 320, 390, 768, 1024, 1280 y 1920, con Chromium y WebKit:
  `Desktop/Capturas-Proyectos/finos-barbers/planes-07-12/`.
- El rebrief: 7 páginas (producto, términos, login, login desde Roble, plataforma, ficha de una
  muestra y Roble) en los mismos 6 anchos, con Chromium y WebKit: sin scroll de costado, el
  producto en blanco y negro y sin vetas, el logo de Roble en su letra y Roble en madera.
  `Desktop/Capturas-Proyectos/finos-barbers/rebrief-c-08-12/`.
- Los arreglos del recorrido, en los mismos 6 anchos con Chromium y WebKit (con una cuenta
  comercial): `Desktop/Capturas-Proyectos/finos-barbers/arreglos-delfi-08-12/`.
