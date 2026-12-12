# Pase: los 4 planes en pesos, los 30 días gratis, la app de cada local, el rebrief y el recordatorio por mail

Rama `retoque/planes-en-pesos` (sale de `retoque/recordatorios`, que es el `main` publicado el
07/12). Migraciones `0026` y `0027`. Decidido por Nico el 07 y el 08/12/2026.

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
- **El recordatorio por mail, 24 horas antes (0027).** Para todos los planes. **Se publica
  APAGADO:** no sale nada hasta el día del dominio (ver abajo, "El día del dominio").
  - **A quién le llega:** a cada cliente con mail, de un local activo, con un turno pendiente o
    confirmado. No le llega al que reservó con menos de 24 horas: le acaba de llegar el de la
    reserva. Le llega una sola vez.
  - **Qué trae:** los datos del turno y dos botones. Si falta la seña, lo dice.
    - **"Sí, voy":** el local ve "Confirmó que viene" en Turnos y en los recordatorios por
      WhatsApp del Inicio. Así sabe a quién no hace falta escribirle.
    - **"No puedo ir":** cancela el turno desde el link, dentro del plazo, y el horario queda
      libre. Si ya pasó el plazo, muestra el WhatsApp del local.
  - **Cómo sale:** el reloj de la base le pide los recordatorios a la app cada 10 minutos, con una
    llave que vive en el Vault de la base. Nadie la escribe ni la ve.
  - **Si Resend falla:** se reintenta hasta 3 veces.
  - **El link de la reserva sigue andando.** El mail lleva uno nuevo, porque el de la reserva no
    está guardado en ningún lado (solo su huella). Los dos sirven igual.
  - **El reloj:** todas las noches borra su registro de más de 14 días.

## El pase (Nico, 10 min, desde la compu de casa)

Todo en Git Bash. El orden importa: la migración va **antes** de publicar.

### 0. La copia de seguridad

```
cd "C:/Users/Usuario/Desktop/ANDRETTA-UNIVERSO/desarrollo-web/finos-barbers"
node scripts/respaldar-base.mjs --env .env.produccion.local
```

Tiene que terminar diciendo dónde guardó la copia.

### 1. Las migraciones 0026 y 0027

```
node scripts/migrate.mjs --env .env.produccion.local --produccion supabase/migrations/0026_planes_en_pesos.sql
node scripts/migrate.mjs --env .env.produccion.local --produccion supabase/migrations/0027_recordatorio_por_mail.sql
```

Cada una tiene que terminar con `✓ Migración aplicada correctamente.` El código publicado hoy no lee
nada de lo nuevo: correrlas antes no rompe nada. La `0027` cambia las tres funciones del link del
turno, pero los links de siempre siguen andando igual. Se pueden correr dos veces.

Si la `0027` falla diciendo que no encuentra `pg_net` o `vault`, avisar: son dos extensiones que
Supabase trae y que en el plan gratis están disponibles.

### 2. Comprobar (SQL Editor del proyecto de producción; solo mira)

```sql
select
  (select string_agg(codigo || ':' || precio_ars, ' ' order by orden) from public.planes) as planes,
  exists (select 1 from information_schema.columns
           where table_schema = 'public' and table_name = 'locales'
             and column_name = 'gratis_hasta') as gratis_hasta,
  (select string_agg(jobname, ' ' order by jobname) from cron.job) as reloj,
  exists (select 1 from vault.secrets where name = 'recordatorios_llave') as llave,
  not exists (select 1 from vault.secrets where name = 'recordatorios_url') as apagado;
```

Tiene que dar:
- `individual:6900 basico:13900 pro:23900 premium:59900`
- `true`
- `archivar-muestras-vencidas limpiar-registro-del-reloj recordatorios-por-mail`
- `true`
- `true`

O, sin SQL: `node scripts/reloj.mjs --env .env.produccion.local` lista las tres tareas y dice
"El recordatorio por mail: APAGADO".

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
- El link de un turno de antes (el del mail o el que guardó el navegador) sigue abriendo el turno.

## El día del dominio: prender el recordatorio por mail

**No es parte de este pase.** Se hace cuando `retoque.com.ar` esté comprado. Hasta ese día no
sale ningún recordatorio, por dos llaves:
- la app no los manda sin `MAIL_REMITENTE`;
- la base no se los pide si no tiene la dirección de la app.

1. **En Resend:** agregar el dominio `retoque.com.ar` y cargar los registros DNS que pide donde
   esté el DNS del dominio (Hostinger o Cloudflare, no nic.ar), hasta que diga **Verified**.
2. **En Hostinger, en las variables de la app:**
   - `MAIL_REMITENTE=turnos@retoque.com.ar`
   - que estén `RESEND_API_KEY` y `NEXT_PUBLIC_APP_URL` (la dirección nueva).
   - Redeployar y **revisar que las variables sigan ahí**: un redeploy ya las borró una vez.
3. **En el SQL Editor de producción**, con la dirección de la app, sin barra al final:

   ```sql
   select public.prender_recordatorios('https://retoque.com.ar');
   ```

   Tiene que decir "Prendido: cada 10 minutos la base le pide a …". Para apagarlo:
   `select public.prender_recordatorios(null);`
4. **A los 10 minutos:** `node scripts/reloj.mjs --env .env.produccion.local` tiene que mostrar,
   en "El recordatorio por mail", respuestas `✓ 200` con `"tomados"`.
   - **401:** la app no es la de esta base.
   - **"apagado":** falta algo del paso 2, y la respuesta dice qué.
5. **La prueba de verdad:** reservar en Roble, con tu mail, un turno para dentro de 2 días. Al otro
   día a esa hora te llega el recordatorio. Tocá "Sí, voy" y fijate que el panel diga "Confirmó que
   viene".

**El tope de Resend:**
- **Plan gratis: 100 mails por día y 3.000 por mes**, sumando todos los mails: reservas,
  cancelaciones y recordatorios. Alcanza para Roble y un par de locales.
- **Si se pasa del tope:** los mails de ese día no salen. Cada recordatorio se reintenta hasta 3
  veces y después se deja.
- **Antes de tener 3 o 4 locales activos:** pasar al plan pago, que según guías de terceros es de
  unos u$s 20 por mes para 50.000. Confirmar el precio en
  [resend.com/pricing](https://resend.com/pricing).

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
`gratis_hasta`). La `0027` también: el código de antes no lee las columnas nuevas, y las funciones
del link siguen aceptando los links de siempre. Si el recordatorio estuviera prendido, apagarlo
antes (`select public.prender_recordatorios(null);`): el código de antes no tiene
`/api/recordatorios`.

## Verificado

- `npm run probar` (12/12): **21 pruebas, 998 controles, todo en verde**, con la app levantada
  contra el Mercado Pago y el Resend de mentira (ver arriba de `scripts/probar-cobros.mjs`).
- El recordatorio por mail (`scripts/probar-recordatorio-mail.mjs`, 59 controles):
  - **A quién le llega y a quién no:** muestra, cancelado, ya pasó, reservó hace un rato, en 30
    horas, sin mail, 3 intentos.
  - **El mail:** remitente, asunto, botones, el link nuevo, la seña, el plazo, y que entre en 320.
  - **Si falla:** Resend rechaza uno, se cae, y el tope de 3 intentos.
  - **Los botones:** "Sí, voy" pide un toque y queda anotado; "No puedo ir" cancela, o muestra el
    WhatsApp si ya pasó el plazo.
  - **El panel:** "Confirmó que viene" y "Le llegó el recordatorio por mail".
  - **El reloj de verdad:** la base, prendida, le pide a la app con su llave y la app contesta 200.
  - **Capturas** del mail, la página del link y el panel, de 320 a 1920 con Chromium y WebKit:
    `Desktop/Capturas-Proyectos/finos-barbers/recordatorio-mail-08-12/`.
- Antes (08/12): **20 pruebas, 931 controles, todo en verde** (los planes: los 4 en la tabla,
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
