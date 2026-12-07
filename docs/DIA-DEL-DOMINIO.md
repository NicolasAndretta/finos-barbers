# El día del dominio de Retoque

> Para Nico. De arriba a abajo, el día que compres `retoque.com.ar`. El código ya está listo en la
> rama `lanzamiento/dominio-retoque`. Al día con todo lo publicado el 06/12, **más** los arreglos
> de esa revisión y los recordatorios por WhatsApp (`retoque/recordatorios`): publicarla es un
> avance limpio sobre `main`.
>
> ⚠️ **La migración 0025** (los recordatorios) tiene que estar corrida antes de publicar. Si ya
> hiciste el pase de `docs/PASE-RECORDATORIOS.md`, está. Si no, corréla primero (§3 de ese pase).
>
> **Tiempo:** alrededor de 1 hora de trabajo, más 24 a 48 horas de espera de DNS y SSL (en los
> `.ar` puede tardar).

## Qué trae la rama (lo que cambia el código)

- **Una sola dirección para todo:** `src/lib/sitio.ts`. La usan los mails de Supabase, el link de
  cada turno, Mercado Pago, Open Graph, robots y el sitemap. Antes, la recuperación de la clave
  leía las variables al revés que el registro.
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
  - El remitente sale de la variable `EMAIL_FROM`.
  - Si el cliente contesta, la respuesta va al mail del local; si el local no lo cargó, a la
    casilla del producto.

## Paso 0: comprar el dominio

1. nic.ar, con tu Clave Fiscal: buscá `retoque.com.ar` y registralo. Antes mirá el INPI (clases 9,
   42 y 44) e Instagram (`@retoque`, `@retoqueapp`).
2. Anotá cuándo vence (un año) y poné un recordatorio un mes antes.

## Paso 1: llevarlo a Hostinger

1. **hPanel:** en el sitio de Retoque, conectá el dominio `retoque.com.ar` **y** `www.retoque.com.ar`.
2. **nic.ar:** delegá el dominio a los nameservers que te muestra hPanel.
3. **Esperá la propagación.** Para mirar: `nslookup retoque.com.ar` o whatsmydns.net.
4. **hPanel → SSL activo:** `https://retoque.com.ar` abre sin aviso de seguridad.

## Paso 2: las variables (hPanel)

| Variable | Valor |
|---|---|
| `NEXT_PUBLIC_APP_URL` | `https://retoque.com.ar` (con `https`, sin barra final, sin comillas) |
| `NEXT_PUBLIC_SITE_URL` | lo mismo |
| `EMAIL_FROM` | `turnos@retoque.com.ar` (recién después del Paso 4: sin el dominio verificado, Resend rechaza) |
| `AVISOS_MAIL` | la casilla que recibe los pedidos de baja |
| `IP_SALTOS_PROXY` | el número de `/plataforma/diag-ip` (abrila ya con el dominio nuevo) |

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

> **Los pagos que se armaron antes del cambio** avisan a la dirección vieja. Si la dirección
> provisoria deja de responder, esos avisos se pierden. La página de vuelta los confirma igual
> cuando el cliente vuelve.

## Paso 4: Resend (los mails)

1. Resend → Domains → agregá `retoque.com.ar`.
2. Cargá en hPanel (DNS) los registros que te da (TXT `resend._domainkey`, y los de `send`).
3. Verify. Recién ahí cargá `EMAIL_FROM` (Paso 2) y hacé redeploy.

> ⚠️ **Los registros, siempre con "Agregar registro", nunca editando uno que ya existe.** En otro
> proyecto quedaron dos TXT viejos que el panel no mostraba, pero los nameservers seguían
> sirviendo: Resend no verificaba. Para mirar si quedó alguno: `nslookup -type=TXT
> send.retoque.com.ar <nameserver de Hostinger>`. Limpio es que no vuelva ningún `text =`.

**Para que el mail llegue a `hola@retoque.com.ar`:** armá en hPanel → Emails un reenvío a
`studioandmar@gmail.com`. Cuando ande, en `src/lib/producto.ts` se cambia `titular.mail` por
`hola@retoque.com.ar` (un commit chico).

## Paso 5: Supabase (los mails de las cuentas)

En Supabase → Authentication:
1. **URL Configuration:** Site URL `https://retoque.com.ar`, y en Redirect URLs agregá
   `https://retoque.com.ar/**`.
2. **SMTP propio con Resend** (Emails → SMTP Settings): host `smtp.resend.com`, puerto 465,
   usuario `resend`, la contraseña es una clave de Resend, remitente `turnos@retoque.com.ar`.
   > Sin SMTP propio, Supabase manda muy pocos mails por hora y, en los proyectos nuevos, solo al
   > equipo del proyecto: los clientes que crean una cuenta no reciben la confirmación. Mirá cómo
   > está el tuyo en el panel.
3. **Las plantillas:** que digan Retoque, no otro nombre.

## Paso 6: revisar

- [ ] `https://retoque.com.ar/api/health` → `{"ok":true,...}`.
- [ ] `https://www.retoque.com.ar/roble` lleva a `https://retoque.com.ar/roble`.
- [ ] `/robots.txt` es el nuestro (dice `Disallow: /plataforma` y la línea `Sitemap:`).
- [ ] `/sitemap.xml` usa el dominio nuevo.
- [ ] El link de la página pegado en WhatsApp muestra la imagen.
- [ ] **Mails a casillas reales** (no las tuyas de prueba de Resend):
  - una reserva sin cuenta en un local activo (te llega con el link del turno);
  - crear una cuenta (te llega la confirmación);
  - un pedido en `/baja` (le llega el aviso a `AVISOS_MAIL`).
- [ ] Conectar Mercado Pago desde un local de prueba: vuelve bien al panel.
- [ ] En el celu y en una compu.

## Paso 7: después

- **UptimeRobot:** un monitor a `https://retoque.com.ar/api/health`, cada 5 minutos.
- **Search Console:** agregá el dominio y mandá el sitemap.
- **El universo:** el vencimiento del dominio y el estado.

## Las trampas, juntas

- **Hostinger borra variables en un redeploy:** revisalas siempre después.
- **Los pagos viejos avisan a la dirección vieja.**
- **Las sesiones no pasan de una dirección a otra:** quien tenía la sesión abierta en la dirección
  provisoria entra de nuevo.
- **Sin el dominio verificado en Resend, los mails no les llegan a los clientes.**
- **Los DNS, nunca editados: agregar y borrar.**
