# El día del dominio de Retoque

> ✅ **Hecho el 13/12/2026.** Lo que quedó y lo que falta están en
> [`PASE-DESPUES-DEL-DOMINIO.md`](PASE-DESPUES-DEL-DOMINIO.md). Lo de abajo queda como registro.

> Para Nico. De arriba a abajo, el día que `retoque.com.ar` pasa a ser la dirección de Retoque. El
> código está listo en la rama `lanzamiento/dominio-retoque`, **al día con lo publicado el 13/12**
> (`main` = `6658d5a`: los planes en pesos, el rebrief y el recordatorio por mail). Publicarla es un
> avance limpio sobre `main`. **No trae migraciones.**
>
> **Tiempo:** alrededor de 1 hora de trabajo, más la espera del DNS y del SSL. En Código Rojo y en
> 369 anduvo el mismo día o al siguiente; en los `.ar` puede llegar a 24 a 48 horas.

## ⚠️ Antes de empezar: el cambio corta la dirección provisoria

Cuando el sitio pasa al dominio (Paso 1.1), `firebrick-giraffe-301726.hostingersite.com` deja de
andar (en Código Rojo dejó de responder). Con ella se cortan:

- **Los links de las muestras que ya se mandaron.** Después del cambio, en `/plataforma`, cada
  muestra → **"Mandarlo por WhatsApp"** otra vez: sale con el dominio nuevo.
- **La app instalada desde la dirección vieja** (Roble en tu celu, la de algún dueño): se borra y se
  instala de nuevo desde `retoque.com.ar/<local>`.
- **Las sesiones:** todos entran de nuevo (vos, Delfi, los dueños).
- **Los avisos de Mercado Pago de los pagos armados antes** (ver el Paso 3).

**Por eso el Paso 1 se hace en un momento tranquilo**, no la noche antes de que Delfi salga a
vender: hasta que el DNS y el SSL anden, la dirección vieja ya no responde y la nueva todavía no.
Comprar el dominio no corta nada.

## Qué trae la rama (lo que cambia el código)

- **Una sola dirección para todo:** `src/lib/sitio.ts`. La usan los mails de Supabase, el link de
  cada turno, los recordatorios, Mercado Pago, Open Graph, robots y el sitemap.
- **`www.retoque.com.ar` → `retoque.com.ar`:** con un 308, en `src/proxy.ts`. La sesión y la
  conexión con Mercado Pago son por dominio: entrar por `www` y volver sin `www` corta la sesión.
- **`/robots.txt`:** Google ve el producto y los locales, y no ve lo privado (plataforma, paneles,
  cuentas, el link de cada turno). Sirve con dominio propio: en la dirección provisoria, Hostinger
  pone el suyo encima.
- **`/sitemap.xml`:** el producto, lo legal y cada local activo.
- **`/api/health`:** dice si anda la base, si está la llave del servidor y si está la dirección
  pública (200 o 503). Es para UptimeRobot y para revisar después de cada deploy.
- **Encabezados de seguridad** en todas las páginas (`next.config.js`), sin CSP.
- **Los mails:**
  - El remitente sale de **`EMAIL_FROM`** (una sola variable para todos, también los
    recordatorios: hasta el 13/12 esos leían `MAIL_REMITENTE`, que ya no existe).
  - Si el cliente contesta (también al recordatorio), la respuesta va al mail del local; si el
    local no lo cargó, a la casilla del producto.

## Paso 0: comprar el dominio

1. nic.ar, con tu Clave Fiscal: registrá `retoque.com.ar` (~$8.500 por año en 2026).
2. Anotá cuándo vence (un año) y poné un recordatorio un mes antes.

## Paso 1: llevarlo a Hostinger (acá se corta la dirección vieja)

1. **hPanel:** en el sitio de Retoque, conectá `retoque.com.ar` **y** `www.retoque.com.ar`.
2. **nic.ar:** delegá el dominio a los nameservers que te muestra hPanel (en Código Rojo fueron
   `orbit.dns-parking.com` y `horizon.dns-parking.com`).
3. **Esperá la propagación.** Para mirar: `nslookup retoque.com.ar` o whatsmydns.net.
4. **hPanel → SSL activo:** `https://retoque.com.ar` abre sin aviso de seguridad.

## Paso 2: las variables (hPanel) y publicar

| Variable | Valor |
|---|---|
| `NEXT_PUBLIC_APP_URL` | `https://retoque.com.ar` (con `https`, sin barra final, sin comillas) |
| `NEXT_PUBLIC_SITE_URL` | lo mismo |
| `AVISOS_MAIL` | la casilla que recibe los pedidos de baja |
| `IP_SALTOS_PROXY` | el número de `/plataforma/diag-ip` (abrila ya con el dominio nuevo) |
| `EMAIL_FROM` | `turnos@retoque.com.ar`, **recién después del Paso 4** (sin el dominio verificado, Resend rechaza) |

**Publicar la rama** (eso ya hace el deploy, que compila con las variables nuevas: las
`NEXT_PUBLIC_*` se fijan al compilar):
```
cd "C:/Users/Usuario/Desktop/ANDRETTA-UNIVERSO/desarrollo-web/finos-barbers"
git push origin lanzamiento/dominio-retoque:main
```

> ⚠️ **Hostinger puede borrar las variables en un redeploy** (pasó el 29/09 en otro proyecto).
> Después de **cada** deploy: que estén todas y que `/api/health` diga
> `{"ok":true,"db":"ok","servidor":"ok","url":"ok"}`.

## Paso 3: Mercado Pago

En tu panel de desarrolladores → la aplicación de la plataforma:
1. **Agregá** la Redirect URI `https://retoque.com.ar/api/mp/oauth/callback`. Dejá también la vieja.
2. "URL del sitio en producción": `https://retoque.com.ar`.
3. El nombre de la aplicación: **Retoque** (es lo que ven los dueños al conectar).

Los locales que ya conectaron su cuenta **no** tienen que reconectar.

> **Los pagos que se armaron antes del cambio** avisan a la dirección vieja, que ya no responde:
> esos avisos se pierden. La página de vuelta los confirma igual cuando el cliente vuelve.

## Paso 4: Resend (los mails)

1. Resend → Domains → agregá `retoque.com.ar`.
2. Cargá en hPanel (DNS) los registros que te da (TXT `resend._domainkey`, y los de `send`).
3. Verify. Recién ahí cargá `EMAIL_FROM` (Paso 2) y hacé redeploy.

> ⚠️ **Los registros, siempre con "Agregar registro", nunca editando uno que ya existe.** En Código
> Rojo quedaron dos TXT viejos que el panel no mostraba, pero los nameservers seguían sirviendo:
> Resend no verificaba. Para mirar si quedó alguno: `nslookup -type=TXT send.retoque.com.ar
> <nameserver de Hostinger>`. Limpio es que no vuelva ningún `text =`.

**Para que el mail llegue a `hola@retoque.com.ar`:** armá en hPanel → Emails un reenvío a
`studioandmar@gmail.com`. Cuando ande, en `src/lib/producto.ts` se cambia `titular.mail` por
`hola@retoque.com.ar` (un commit chico).

**El tope del plan gratis de Resend: 100 mails por día y 3.000 por mes**, sumando todos (reservas,
cancelaciones y recordatorios). Alcanza para Roble y un par de locales. Si se pasa, los mails de
ese día no salen (cada recordatorio se reintenta hasta 3 veces y se deja). **Antes de tener 3 o 4
locales activos, pasar al pago** (según terceros, unos u$s 20 por mes para 50.000: confirmarlo en
[resend.com/pricing](https://resend.com/pricing)).

## Paso 5: Supabase (los mails de las cuentas)

En Supabase → Authentication:
1. **URL Configuration:** Site URL `https://retoque.com.ar`, y en Redirect URLs agregá
   `https://retoque.com.ar/**`. Sin esto, los links de confirmar la cuenta y de recuperar la clave
   vuelven a la dirección vieja.
2. **SMTP propio con Resend** (Emails → SMTP Settings): host `smtp.resend.com`, puerto 465,
   usuario `resend`, la contraseña es una clave de Resend, remitente `turnos@retoque.com.ar`.
   > Sin SMTP propio, Supabase manda muy pocos mails por hora y, en los proyectos nuevos, solo al
   > equipo del proyecto: los clientes que crean una cuenta no reciben la confirmación, y
   > "¿Olvidaste tu contraseña?" no le llega a nadie de afuera. Mirá cómo está el tuyo en el panel.
3. **Las plantillas:** que digan Retoque, no otro nombre.

## Paso 6: prender el recordatorio por mail

Hasta acá no sale ningún recordatorio, por dos llaves: la app no los manda sin `EMAIL_FROM`, y la
base no se los pide si no tiene la dirección de la app.

1. Que estén `EMAIL_FROM`, `RESEND_API_KEY` y `NEXT_PUBLIC_APP_URL` (Pasos 2 y 4).
2. **En el SQL Editor de producción**, sin barra al final:

   ```sql
   select public.prender_recordatorios('https://retoque.com.ar');
   ```

   Tiene que decir "Prendido: cada 10 minutos la base le pide a …". Para apagarlo:
   `select public.prender_recordatorios(null);`
3. **A los 10 minutos:** `node scripts/reloj.mjs --env .env.produccion.local` tiene que mostrar,
   en "El recordatorio por mail", respuestas `✓ 200` con `"tomados"`.
   - **401:** la app no es la de esta base.
   - **"apagado":** falta una variable, y la respuesta dice cuál.
4. **La prueba de verdad necesita un local activo:** en una muestra (Roble incluida) las reservas
   son de prueba y no sale ningún mail. Se prueba con el primer local que se active: un turno con
   tu mail para dentro de 2 días, al otro día llega el recordatorio, tocás "Sí, voy" y el panel
   dice "Confirmó que viene".

## Paso 7: revisar

- [ ] `https://retoque.com.ar/api/health` → `{"ok":true,...}`.
- [ ] `https://www.retoque.com.ar/roble` lleva a `https://retoque.com.ar/roble`.
- [ ] `/robots.txt` es el nuestro (dice `Disallow: /plataforma` y la línea `Sitemap:`).
- [ ] `/sitemap.xml` usa el dominio nuevo.
- [ ] El link de la página pegado en WhatsApp muestra la imagen.
- [ ] En `/plataforma`, el link de cada muestra ya dice `retoque.com.ar`: mandalos de nuevo.
- [ ] Roble, instalada de nuevo en tu celu desde `retoque.com.ar/roble`.
- [ ] **Mails a casillas reales** (no las tuyas de prueba de Resend):
  - una reserva sin cuenta en un local activo (te llega con el link del turno);
  - crear una cuenta (te llega la confirmación);
  - un pedido en `/baja` (le llega el aviso a `AVISOS_MAIL`).
- [ ] Conectar Mercado Pago desde un local de prueba: vuelve bien al panel.
- [ ] En el celu y en una compu.
- [ ] El texto de Delfi y su kit: la dirección nueva.

## Paso 8: después

- **UptimeRobot:** un monitor a `https://retoque.com.ar/api/health`, cada 5 minutos.
- **Search Console:** agregá el dominio y mandá el sitemap.
- **El universo:** el vencimiento del dominio y el estado.

## Las trampas, juntas

- **El Paso 1 corta la dirección vieja:** links de muestras, apps instaladas y sesiones.
- **Hostinger borra variables en un redeploy:** revisalas siempre después.
- **Los pagos viejos avisan a la dirección vieja.**
- **Sin el dominio verificado en Resend, los mails no les llegan a los clientes.**
- **Los DNS, nunca editados: agregar y borrar.**
