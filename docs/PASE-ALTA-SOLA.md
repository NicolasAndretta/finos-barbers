# Pase: el alta sola del local (noche del 13 al 14/12/2026)

> Para Nico. Lo que se hizo de noche en la rama `retoque/alta-sola`, cómo verlo andando y lo que
> espera tu OK. **Nada tocó producción ni Hostinger, y la rama no está pusheada.**

## Lo que necesita tu OK, en orden

1. **Mirarlo andando en la PC** (abajo, "Cómo verificarlo"). Son 10 minutos.
2. **La copia de la base de producción**, antes de tocarla:
   ```
   node scripts/respaldar-base.mjs --env .env.produccion.local
   ```
3. **Las migraciones 0028 y 0029 en producción, ANTES del deploy.** El código nuevo llama a las
   funciones de la 0028. Si se corren antes de publicar, no se rompe nada.
   ```
   node scripts/migrate.mjs --env .env.produccion.local --produccion supabase/migrations/0028_alta_sola.sql supabase/migrations/0029_sin_precio_usd.sql
   ```
   - La 0028 **se frena sola** si algún local usa una dirección que ahora queda reservada (por
     ejemplo `prueba`, `test`, `demo` o `local`). Cada archivo va en su propia transacción, así que
     si se frena no queda nada a medias. Si pasa, se renombra ese local y se vuelve a correr.
   - La 0029 borra `planes.precio_usd`. Ningún código la lee desde el deploy del 13/12.
4. **El merge a `main`**, que deploya en Hostinger. Es un fast-forward de `origin/main` (tu `main` local
   quedó viejo: ver "Los commits", abajo). Después del deploy:
   - Mirar en el hPanel que sigan todas las variables (Hostinger ya borró variables en un redeploy).
   - Sumar **`ALIAS_COBRO_PLANES`**: el alias al que los locales te transfieren el plan. Va en una
     variable y no en el código, porque el repo es público. Sin ella, el mensaje de cobro ofrece
     pasar los datos por WhatsApp.
   - Revisar `/api/health`.
5. **Malva en producción**, después del deploy (antes, la página del producto no la muestra):
   ```
   node scripts/migrate.mjs --env .env.produccion.local --produccion supabase/demos/malva.sql
   ```
   Es la demo de estética. Los datos son inventados, el WhatsApp es el del producto y no tiene
   reseñas. Si `malva` ya existe, no toca nada.
6. **Una prueba del alta en producción**, con un mail tuyo:
   - Desde `retoque.com.ar/para/unas`, tocá "Empezá gratis".
   - Tiene que llegar el mail para confirmar la cuenta. Al tocarlo, seguís con los datos del local.
     La plantilla de Supabase **no hay que cambiarla**: lo que hace falta viaja en la cuenta.
   - A la casilla de `AVISOS_MAIL` le tiene que llegar el aviso del local nuevo.
   - Después, desde `/plataforma`, "Pausar para revisarlo". Si lo querés borrar del todo, avisame y
     armo el script.
7. **Resend pago antes de mover el alta.** Cada alta gasta mails (la confirmación y el aviso) del
   cupo gratis, que es compartido. Es el punto 8 del pase anterior, ahora más urgente.

## Lo que decidí yo (para que lo mires)

- **El local que se da de alta solo arranca sin seña.** Todavía no cargó un alias ni conectó Mercado
  Pago. Con la seña del 40 % por defecto, cada turno quedaba "pendiente" de una seña que el cliente
  no tenía cómo pagar. La pantalla de "listo" le dice cómo prenderla desde su panel.
- **La pausa no es automática.** `/plataforma` muestra arriba qué locales hay que avisar (vence en
  5 días o menos, o ya venció) y cuáles pausar (no pagó a los 35 días). El admin toca el botón.
  Cortarle la página a alguien sin que nadie mire me pareció de las cosas delicadas: si la querés
  automática, se hace con el reloj de la base (como el recordatorio).
- **Los avisos de cobro los manda una persona.** En la ficha del local, "Avisarle por WhatsApp"
  abre el chat con el local y el mensaje ya escrito (o por mail, o "Copiar el mensaje"). En su
  panel, el dueño tiene "Pagar por WhatsApp", que le escribe al WhatsApp del producto. El aviso
  sale a los 25 días y la pausa a los 35, como se decidió.
- **El alias de cobro va en la variable `ALIAS_COBRO_PLANES`**, no en `producto.ts`, porque el repo
  es público.
- **Los frenos:**
  - Por conexión: 5 cuentas y 5 locales por hora, y 120 revisiones de la dirección por hora.
  - Entre todos: 20 altas por día.
  - El campo trampa, como en los pedidos de baja.
  - Una cuenta, un local.
  - Sin el mail confirmado no se crea nada.
  - La base revisa todo otra vez.
- **Los nombres reservados:** los de siempre, más las páginas nuevas (`empezar`, `para`), los que se
  confunden con la marca (`retoque…`, `andmar…`) y los genéricos (`demo`, `prueba`, `test`,
  `local`, `pagos`…). La lista está en la 0028, sección 1.
- **El alta pide lo mínimo:** rubro, nombre, dirección web, dirección, barrio y WhatsApp, más el
  plan. Si no elige plan, queda en Básico. La dueña o el dueño queda como primer profesional, con el
  horario de base de lunes a sábado de 10 a 20 y los servicios de la plantilla de su rubro.
- **Malva** es la demo de uñas, pestañas y estética. Roble sigue siendo la de barberías y
  peluquerías.

## Qué se hizo

### 1. El alta sola (`/empezar`)

Tres pasos, sin el equipo:

| Paso | Qué pasa |
|------|----------|
| **`/empezar`** (la cuenta) | Nombre, apellido, mail y contraseña. En producción llega el mail para confirmar; al tocarlo, sigue en el paso 2 con la sesión abierta. |
| **`/empezar/local`** | El rubro, el nombre, la dirección web (se arma sola; avisa si está ocupada o reservada y sugiere libres), la dirección, el barrio, el WhatsApp y el plan. |
| **`/empezar/listo`** | El link para copiar y compartir por WhatsApp, "Gratis hasta el…", los 3 primeros pasos (servicios, horarios, logo y seña) y "Ir a mi panel". |

- La página queda **activa** en `retoque.com.ar/<su-nombre>` en el momento, con 30 días gratis
  desde ese día. La base guarda que se dio de alta sola (`origen = 'alta'`).
- **Un mail a `AVISOS_MAIL` por cada alta**, con los datos y los links a la página y a su ficha en
  la plataforma. Respondiéndolo, le escribís a quien se dio de alta.
- **`/plataforma/nuevo` sigue igual.** Lo nuevo se suma.
- El rubro y el plan que la persona tocó en la página del producto llegan ya elegidos.
- Google no ve `/empezar` (está en `noindex` y en `robots.txt`).

### 2. La página del producto para los 5 rubros

- **`/para/barberias`, `/para/peluquerias`, `/para/unas`, `/para/pestanas-y-cejas` y
  `/para/estetica`**. Cada una tiene su título y su h1 con la frase que se busca ("Turnos online
  para uñas"), sus problemas, su demo, su imagen para compartir y su canonical. Están en el
  sitemap. Cualquier otro rubro da 404.
- La principal (`/`) habla de todos los rubros. El llamado es **"Empezá gratis"** y lleva al alta
  con el rubro o el plan. "¿Preferís que te la armemos?" sigue yendo al WhatsApp.
- Las dos demos, Roble y Malva, con la foto de celu de cada una.
- Las preguntas, al día: cómo se paga, qué pasa si dejo de pagar, si hace falta tarjeta.

### 3. Los términos (y la privacidad)

- **Punto 5 nuevo, "Cómo se paga"**, con lo decidido el 13/12:
  - Transferencia, o un link de Mercado Pago si quiere usar tarjeta.
  - El anual, en una sola transferencia: paga 10 y usa 12.
  - El aviso a los 25 días y la pausa a los 35, sin borrar nada.
  - Vuelve apenas paga, y los días pausados no se cobran.
- **Los puntos 3 y 4, al día:** los 30 días gratis, sin tarjeta (punto 3), y el precio, que se puede
  actualizar como mucho cada 6 meses con 30 días de aviso (punto 4).
- El débito automático (cuando haya 5 locales) no está en los términos: es cómo lo cobrás vos.
  Cuando se arme, se suma.
- Renumerados del 6 al 17. El 12 (la baja) dice que la página "se pausa", y el 13 es "Cuándo
  podemos pausar un local".
- La privacidad suma el WhatsApp del local y los pagos de su plan.
- Fecha de los legales: 14 de diciembre de 2026.
- **Leé el punto 5 entero**: es lo que firma el local.

### 4. La pausa del local que no paga

- **Pausado = `suspendido` con un motivo**: `pago` (no pagó) o `revision` (lo pausó el admin para
  revisarlo, por ejemplo un alta trucha).
- **El público ve un aviso**, igual en los dos casos y sin contar por qué: "Por el momento no está
  tomando turnos desde acá", con el botón de su WhatsApp y su dirección. No puede reservar.
- **El dueño sigue entrando a su panel** y ve por qué está pausado y qué hacer. No se borra nada:
  turnos, clientes y caja quedan como estaban.
- **En `/plataforma/<local>`** (solo el admin):
  - "Pausar por falta de pago", "Pausar para revisarlo" y "Reactivar".
  - **"Anotar un pago"**: meses, monto (sugiere precio × meses; el año cuenta 10) y medio. Corre
    la fecha hasta la que está pago y, si estaba pausado por el pago, **la página vuelve sola**.
  - El historial de pagos.
  - "Avisarle por WhatsApp" (o por mail), con el mensaje armado según la etapa.
- **En el panel del dueño**, el aviso cuando se acerca el vencimiento, cuando venció y cuando se
  pausó. En el inicio, "Prueba gratis: te quedan N días".

### 5. Del pase anterior

| Punto | Estado |
|-------|--------|
| **5.** Volver al local al confirmar la cuenta | ✅ El local viaja en la cuenta (`user_metadata`), y `/auth/callback` lo lee de ahí. La plantilla de Supabase no cambia. |
| **6.** Errores de login en castellano | ✅ `src/lib/errores-auth.ts`: credenciales, mail sin confirmar, cuenta ya registrada, demasiados intentos, link vencido y otros. En el login, el registro y la contraseña nueva. |
| **7.** La imagen para WhatsApp, `og:url` y `canonical` | ✅ Cada local tiene su imagen (nombre, rubro, barrio y su color). Hay canonical y og:url en la página del local, en reservar, en la tienda y en las del producto. `metadataBase` está en todo el sitio. |
| **10.** Cómo paga el local | ✅ Las tareas 3 y 4. |
| **13.** Borrar `planes.precio_usd` | ✅ La migración 0029. |
| 8, 9, 11, 12, 14 | No eran de esta noche. |

## Cómo verificarlo

En esta PC, la base local ya tiene la 0028, la 0029 y Malva. En otra PC:
`node scripts/migrate.mjs supabase/migrations/0028_alta_sola.sql supabase/migrations/0029_sin_precio_usd.sql supabase/demos/malva.sql`.

⚠️ **El puerto 3000 está ocupado** por un `next start` que dejó prendido la sesión de Retoque del
13/12 a las 18:32. No lo toqué porque no lo había prendido yo, y quedó sirviendo un build que se
rearmó debajo suyo. Cerralo antes de probar: Ctrl+C en su terminal, o en el Administrador de
tareas, el `node` de "next start -p 3000". Yo probé en el **3001**.

1. Armar y levantar (en Git Bash, parado en el proyecto, con Docker prendido):
   ```
   NEXT_PUBLIC_APP_URL=http://127.0.0.1:3000 npm run build
   node scripts/resend-falso.mjs   # en otra terminal: el Resend de mentira
   NEXT_PUBLIC_APP_URL=http://127.0.0.1:3000 RESEND_BASE_URL=http://127.0.0.1:3998 RESEND_API_KEY=prueba \
     EMAIL_FROM=turnos@retoque.test AVISOS_MAIL=avisos@retoque.test npx next start -H 127.0.0.1 -p 3000
   ```
   Para ver el alias en el mensaje de cobro de la ficha, sumá `ALIAS_COBRO_PLANES=un.alias` al
   `next start`.
2. **A mano, en el celu** (o en la compu con el modo celu):
   - Abrí `http://127.0.0.1:3000/para/unas` y tocá "Empezá gratis".
   - Creá la cuenta. En la PC no se confirma el mail: sigue derecho.
   - Cargá el local y tocá "Crear mi página". Mirá la página nueva y reservá un turno.
   - Entrá a `/plataforma` con tu cuenta y buscá el local: pausalo, mirá su página, anotale un pago.
3. **Las pruebas:**
   - `node scripts/probar-alta.mjs`: el alta de punta a punta, en unos 2 minutos.
   - `npm run probar`: todo, en unos 10 minutos. Para cobros, la app tiene que estar levantada además
     contra el Mercado Pago de mentira (arriba de `probar-cobros.mjs`).

**Lo que prueba `probar-alta.mjs`** (nueva, también corre en `npm run probar`):
- De `/para/unas` al local andando, y una reserva con su mail de confirmación.
- Lo que queda en la base, y el aviso al equipo.
- La confirmación por mail como en producción: con el link `token_hash`, sin confirmar no se crea
  nada, y el registro desde un local vuelve a ese local.
- Los errores en castellano.
- Los frenos: el campo trampa, el tope por conexión, el de 20 por día y los nombres reservados.
- La pausa desde la plataforma, hasta anotar el pago y que la página vuelva.
- Las pantallas del alta de 320 a 1920 px, en Chromium y WebKit.

## El resultado

- **Tipos, lint y build en verde.** Lint: 0 errores. Los 6 avisos que quedan son de antes, en
  archivos que esta noche no se tocaron.
- **`npm run probar`: 22 pruebas, 1152 controles, todo en verde.** Corrió contra el build final,
  armado para el 3001, con el Resend y el Mercado Pago de mentira.
- **Lo que la batería frenó esta noche, y cómo quedó:**
  - `probar-matriz` frenó la tabla nueva y las funciones nuevas hasta que quedaron anotadas como
    revisadas. Ahora la matriz cubre 14 tablas. Además, `fecha_de_la_pausa` (es de un disparador)
    ya no se puede llamar desde afuera. Ese cierre se sumó a la 0028 después de correrla en la PC;
    como la 0028 se puede correr de nuevo sin romper nada, en producción va todo junto.
  - `probar-locales` buscaba el texto viejo del aviso ("no está tomando reservas").
  - `probar-recordatorio-mail` fallaba por el reset del Resend de mentira (está en "Lo que
    encontré de paso").
  - `probar-cobros` se cortó una vez: esperó 30 segundos el checkout de Mercado Pago de mentira
    y no llegó. Ese paso no se tocó esta noche. Sola pasó entera, y en la corrida final también.
- **Las pantallas, de 320 a 1920 px (320, 375, 768, 1024, 1440 y 1920), en Chromium y WebKit:**
  - El alta (`/empezar`, `/empezar/local` y `/empezar/listo`): son 36 cargas, dentro de
    `probar-alta`.
  - Las otras 15 pantallas tocadas, en un barrido aparte:
    - `/` y las 5 de `/para/`.
    - Términos y privacidad.
    - La página pausada y su reserva.
    - El panel de la dueña, con el aviso de cobro y pausado.
    - `/plataforma` y la ficha, en aviso y pausada.

    Son 180 cargas. En ninguna hay scroll de costado ni algo que se salga, ni imágenes rotas. La
    ficha trae el alias de `ALIAS_COBRO_PLANES`.
  - Las miré a ojo, en el ancho del celu y en el de la compu. Salió un arreglo: la dirección del
    local pausado tenía poco contraste (4,1:1, y el texto chico pide 4,5:1). Ahora va más clara.
  - Las capturas quedaron en la PC, fuera del repo (`_e2e_shots/` está en el `.gitignore`): las de
    las pruebas en `_e2e_shots/`, y las del barrido en `_e2e_shots/barrido-14-12/` (en 320 y en 1440,
    de cada pantalla y en los dos navegadores).

## Lo que encontré de paso

- **`node scripts/preparar-desarrollo.mjs` sobre una base que ya existe** falla en la 0000 ("column
  role does not exist"). Ya estaba así, y en una base nueva anda. Lo dejo anotado.
- **El error del login no tenía `role="alert"`**, así que los lectores de pantalla no lo anunciaban.
  Ya lo tiene.
- **Las imágenes para compartir usan la letra de fábrica de next/og**, no Montserrat. Se ven bien;
  si un día se quiere la de la marca, hay que sumar el archivo de la fuente.
- **WebKit en Windows dibuja más fina la Montserrat.** Es lo ya conocido, no un problema de la
  página.
- **`probar-recordatorio-mail` no vaciaba el Resend de mentira.** El `reset` salía por GET y el
  Resend de mentira solo lo toma por POST. Pasaba igual porque la prueba levantaba un Resend nuevo.
  Con uno ya prendido, como esta noche, le quedaban los mails de las otras pruebas y fallaba en
  dos controles. Ya va por POST.
- **El titular de la página del producto** dice "Que tus clientes reserven solos" en todos los
  rubros. En uñas, pestañas y estética el resto de la página habla de "clientas". Si querés, ahí
  puede decir "Que tus clientas reserven solas". No lo cambié porque es el lema de la página.

## Los commits (rama `retoque/alta-sola`, sin push)

La rama sale de `origin/main` (`09b6298`, lo publicado el 13/12). Arriba tiene el pase del 13/12
(`d0309c8`, solo docs) y los commits de esta noche. Tu `main` local quedó viejo (`5a044c0`, del
03/12): el merge es contra `origin/main`, y es un fast-forward.

| Commit | Qué tiene |
|--------|-----------|
| `912c7f2` | Las migraciones 0028 y 0029, los errores del login en castellano y la vuelta al local al confirmar la cuenta. |
| `3089d4d` | `/empezar` (cuenta, local y listo), el aviso de cobro y la pausa. |
| `1cdd7fd` | La página para los 5 rubros, la demo de Malva y los términos del cobro. |
| `6065f8a` | El punto 7: la imagen para compartir de cada local, canonical y og:url. |
| `d53782c` | La prueba del alta de punta a punta, la foto de Malva y el alta sin seña. |
| `718aa87` | El alias de cobro en una variable y las pruebas al día con la 0028. |
| Los últimos | El contraste del local pausado, la bitácora (`MULTITENANT.md`), el pase anterior marcado, este informe y dónde quedaron las capturas. |

Todos con tu autoría y sin push.
