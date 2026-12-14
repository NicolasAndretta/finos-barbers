# Pase: después del dominio (13/12/2026)

> Para la próxima sesión de Retoque. La etapa del dominio se cerró la noche del 13/12. Arriba está
> lo que quedó en producción; abajo, lo que falta, en orden.

## Lo que quedó en producción el 13/12

**El código.** `main` = `09b6298`: la rama `lanzamiento/dominio-retoque` entera, con los planes
en pesos, el rebrief y el recordatorio por mail (0027). No trae migraciones nuevas.

**El dominio.**
- `retoque.com.ar` está registrado en nic.ar y vence el 13/12/2027.
- El DNS está en Hostinger.
- El SSL es de Let's Encrypt y se renueva solo.
- `www` y `http` llevan a `https://retoque.com.ar`.
- La dirección provisoria de Hostinger ya no anda.

**Las variables en el hPanel.**
- `NEXT_PUBLIC_APP_URL` y `NEXT_PUBLIC_SITE_URL`.
- `RESEND_API_KEY`: una llave propia de Retoque, solo de envío.
- `EMAIL_FROM=turnos@retoque.com.ar`.
- `IP_SALTOS_PROXY=3`.
- `AVISOS_MAIL`.

**Resend.**
- `retoque.com.ar` quedó en *Verified*.
- La cuenta es compartida con otro proyecto, así que el cupo del plan gratis (100 mails por día,
  3.000 por mes) es de los dos.

**Supabase Auth.**
- Site URL: `https://retoque.com.ar`.
- Redirect URLs: `https://retoque.com.ar/**`.
- SMTP: por Resend.
- Plantillas en español: *Reset password* y *Confirm signup*, con `{{ .TokenHash }}` y no con
  `{{ .ConfirmationURL }}`. La app usa PKCE, y con el link de fábrica el mail solo anda en el mismo
  navegador donde se pidió. `/auth/callback` acepta los dos.
- Las otras plantillas (Invite, Magic link, Change email, Reauthentication) no se usan y siguen en
  inglés.
- ⚠️ **La base de producción es la misma que usa la web de 369, pero 369 no usa Auth:** su panel
  entra con una clave propia. Cambiar Site URL, SMTP o plantillas no la afecta. **Rotar las llaves
  del proyecto, sí.**

**Mercado Pago.** Quedaron cargados el nombre "Retoque", la URL del sitio y la Redirect URI
`https://retoque.com.ar/api/mp/oauth/callback`.

**Reservar sin cuenta.** Anda desde la 0020 y la 0022. Los mails al cliente (confirmación,
cancelación y recordatorio) salen **solo en locales activos**. En una muestra, el link del turno
sale en pantalla.

**Lo que se revisó esa noche**, todo bien:
- `/api/health`.
- `/`, `/roble` y `/login`, de 320 a 1920 de ancho, en Chromium y WebKit.
- El login en el dominio nuevo.
- `robots.txt` y `sitemap.xml`, con el dominio.
- El aviso de un pedido de baja de prueba llegó a la casilla de avisos. El pedido se borró.
- "¿Olvidaste tu contraseña?": Supabase lo mandó por el SMTP.

## Lo que falta, en orden

> **14/12/2026:** los puntos 5, 6, 7, 10 y 13 quedaron hechos en la rama `retoque/alta-sola`, junto
> con el alta sola del local y las páginas por rubro. Esperan el OK de Nico (migraciones y merge):
> [`PASE-ALTA-SOLA.md`](./PASE-ALTA-SOLA.md).

1. **El recordatorio por mail.** Al escribir este pase seguía **APAGADO**. Revisar con
   `node scripts/reloj.mjs --env .env.produccion.local`. Si dice APAGADO, Nico corre en el editor
   SQL de Supabase:
   ```sql
   select public.prender_recordatorios('https://retoque.com.ar');
   ```
   Después, otra vez `reloj.mjs`. La próxima vuelta (cada 10 minutos) tiene que responder 200.
   Sin locales activos, va a decir 0 enviados.
2. **Nico reinstala Roble** en su celu desde `retoque.com.ar/roble`. La app vieja apunta a la
   dirección muerta.
3. **UptimeRobot:** un monitor a `https://retoque.com.ar/api/health`, cada 5 minutos. Si había uno
   a la dirección vieja, se cambia. Además evita que Supabase pause la base por falta de uso.
4. **Search Console:** agregar el dominio y mandar el sitemap.
5. ✅ *(rama `retoque/alta-sola`)* **El botón "volver al local" al confirmar una cuenta.**
   - El problema: el registro manda `?local=` en `emailRedirectTo`, pero la plantilla nueva arma el
     link con `{{ .SiteURL }}`, así que el `local` se pierde.
   - El arreglo: sumar `local` a `options.data` del `signUp` en
     [`register/actions.ts`](../src/app/(auth)/register/actions.ts).
   - En la plantilla *Confirm signup*, agregar `{{ if .Data.local }}&local={{ .Data.local }}{{ end }}`
     al final del link.
   - Probarlo en local, con Inbucket.
6. ✅ *(rama `retoque/alta-sola`)* **Los errores de login en inglés.** [`login/actions.ts`](../src/app/(auth)/login/actions.ts)
   devuelve el `error.message` de Supabase, por ejemplo "Invalid login credentials". El registro
   hace lo mismo, por ejemplo "User already registered". Hay que traducir los conocidos:
   credenciales, mail sin confirmar, cuenta ya registrada y demasiados intentos.
7. ✅ *(rama `retoque/alta-sola`)* **La imagen de las muestras para WhatsApp.**
   [`[local]/layout.tsx`](../src/app/[local]/layout.tsx) no define `openGraph`. Hoy el link de una
   muestra se ve con el nombre y la descripción, sin imagen. La solución es un `opengraph-image`
   por local, con el nombre y el color o el logo del local. De paso, sumar `og:url` y `canonical`,
   que no están en ninguna página.
8. **El plan pago de Resend, antes de tener 3 o 4 locales activos.** El cupo gratis es compartido,
   y el recordatorio no tiene tope.
9. **Las pruebas que esperan al primer local activo:**
   - el recordatorio, que en una muestra no manda nada;
   - una reserva sin cuenta: tiene que llegar el mail con el link del turno;
   - crear una cuenta: tiene que llegar la confirmación con la plantilla nueva;
   - "Conectar Mercado Pago": tiene que volver bien al panel con la Redirect URI nueva.
10. ✅ *(rama `retoque/alta-sola`)* **Cómo paga el local después de los 30 días gratis.** Se diseña con Nico: no hay nada armado,
    salvo la fecha "gratis hasta" en `/plataforma`. **No resolverlo sin él.**
11. **`PRODUCTO.titular.mail` a `hola@retoque.com.ar`**, si se arma el reenvío de esa casilla, en
    [`src/lib/producto.ts`](../src/lib/producto.ts). Hoy es la casilla de andmar. También es el
    *reply-to* de los mails cuando el local no cargó el suyo.
12. **Si cambia el titular** del producto, actualizar los términos y `producto.ts`.
13. ✅ *(rama `retoque/alta-sola`, migración 0029)* **Borrar `planes.precio_usd`.** La 0026 la dejó, y el código ya no la lee: `grep -rn precio_usd
    src` no da nada. Va en una migración chica.
14. **El WhatsApp automático (Cloud API de Meta).** Espera el chip de Retoque.

## Detalles sueltos

- El comentario de la 0027 todavía dice `MAIL_REMITENTE`. Ya está aplicada en producción, así que
  no se toca: la variable es `EMAIL_FROM`.
- La rama `lanzamiento/dominio-retoque` en GitHub quedó vieja (`493e9f6`). Todo lo suyo ya está en
  `main`, así que se puede borrar.
- En Roble quedó un turno cancelado de prueba, "Prueba Nico borrar". No molesta.

## Las trampas que siguen valiendo

- **Un push a `main` deploya.** Se trabaja en una rama, y `main` lo toca Nico.
- **Hostinger puede borrar variables en un redeploy.** Después de cada uno, revisarlas en el hPanel
  y mirar `/api/health`.
- **Las `NEXT_PUBLIC_*` se graban en el build.** Si se cambia una, hay que redeployar.
- **Los scripts contra producción leen `.env.produccion.local`.** Que nunca impriman una llave, y
  que sean de solo lectura salvo que Nico diga otra cosa.
