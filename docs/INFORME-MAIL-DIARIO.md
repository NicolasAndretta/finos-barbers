# Informe: el domicilio y el mail diario de cobros (16/12/2026)

> Rama `retoque/mail-diario`, desde `main` (`e7813fa`). **Sin push y sin tocar producción.**
> Probado con la base local (Docker), el Resend de mentira y la app compilada.

## Lo que se hizo

| Commit | Qué |
|---|---|
| `0bdc53b` | **El domicilio en los términos y la privacidad:** `Albariño 2356, Ciudad Autónoma de Buenos Aires` (`src/lib/producto.ts`). Fecha de los legales: 16 de diciembre de 2026. |
| `6a8a112` | **El mail diario de cobros** (migración `0030`, `src/lib/mail-de-cobros.ts`, la prueba nueva). |

### El mail diario
- Todos los días, **desde las 9 de Argentina**, le llega a `AVISOS_MAIL` un mail corto, con lo más
  urgente arriba:
  - **Para pausar:** pasaron los 35 días. Sale todos los días hasta que lo pausás o paga.
  - **Vencidos:** venció y todavía no se pausa. Sale todos los días: falta el pago.
  - **Vencen hoy:** el segundo aviso.
  - **Para avisar hoy:** faltan 5 días (el día 25). Sale ese día solo. Los días siguientes no se
    repite, porque ya le avisaste.
  - Cada local, con el link a su ficha en `/plataforma`, donde ya están el mensaje armado, el botón
    para anotar el pago y el de pausar.
- **Si no hay nada, no se manda.**
- **Las etapas son las de `/plataforma`:** salen de `cobroDe` (`src/lib/cobro.ts`), no de otra
  cuenta. Las demos (Roble, Malva), las muestras y los pausados no van.
- **No hay reloj nuevo:** lo dispara el mismo pedido que los recordatorios, que la base hace cada 10
  minutos a `/api/recordatorios` con la llave de su Vault. Pide la misma llave. Si fallan los
  recordatorios, el mail de cobros sale igual, y al revés.
- **Llamarlo de más no manda dos mails:** cada día queda anotado en `mails_de_cobros`. Si Resend
  se cae, se reintenta 10 minutos después, hasta 3 veces por día. Si un intento queda colgado, se
  retoma a los 10 minutos.
- `node scripts/reloj.mjs` ahora también muestra cómo salió el mail los últimos 5 días.

### Cómo se ve (390 px)
![El mail de cobros](./capturas-mail-diario/mail-de-cobros-390.png)

En la compu: [`mail-de-cobros-1280.png`](./capturas-mail-diario/mail-de-cobros-1280.png). El
domicilio: [`terminos-390.png`](./capturas-mail-diario/terminos-390.png),
[`privacidad-1280.png`](./capturas-mail-diario/privacidad-1280.png) (y las otras dos en la misma
carpeta).

### Las pruebas
- `npm run probar`: **las 23 en verde**. Entre ellas `probar-planes` (57 ✓), `probar-alta` (91 ✓),
  `probar-recordatorio-mail` (60 ✓) y `probar-producto` (108 ✓).
- **Nueva:** `scripts/probar-mail-de-cobros.mjs` (35 ✓). Corre fechas adelantadas en la base local y
  prueba la llave, quién va y en qué apartado, una vez por día (también con tres pedidos a la vez),
  Resend caído, el intento colgado, el tope de 3 intentos, el día sin nada que mandar, y que el mail
  entre sin scroll de costado a 320, 390 y 1280.
- El domicilio se ve en `/terminos` y `/privacidad`, a 390 y a 1280, sin desbordes.

## Lo que necesita tu OK para producción, en orden

1. **Copia de seguridad:**
   ```
   cd "C:/Users/Usuario/Desktop/ANDRETTA-UNIVERSO/desarrollo-web/finos-barbers"
   node scripts/respaldar-base.mjs --env .env.produccion.local
   ```
2. **La migración `0030`, antes de publicar.** Suma una tabla vacía y dos funciones, y no toca
   datos. Desde la terminal:
   ```
   node scripts/migrate.mjs --env .env.produccion.local --produccion supabase/migrations/0030_mail_de_cobros.sql
   ```
   O pegando el archivo en el SQL Editor de Supabase (proyecto de producción). Para comprobarla
   (tiene que dar `true`):
   ```sql
   select to_regprocedure('public.tomar_mail_de_cobros(text)') is not null as "0030";
   ```
3. **Publicar:** `git push origin retoque/mail-diario:main` (Hostinger deploya solo).
4. **hPanel: ninguna variable nueva.** Tienen que estar las que ya usan los recordatorios y el
   alta:
   - `AVISOS_MAIL`: la casilla donde querés recibirlo. **Si falta, el mail no sale** (ya estaba
     marcado para confirmar en `INFORME-LISTO-PARA-COBRAR.md`).
   - `EMAIL_FROM`, `RESEND_API_KEY` y `NEXT_PUBLIC_APP_URL`: ya están, porque los recordatorios
     andan.
   - `MAIL_COBROS_DESDE_HORA`: **no la cargues.** Sin ella sale desde las 9. Es para las pruebas,
     o para cambiar la hora si algún día querés.
   - Después del deploy, mirá que sigan todas: un redeploy de Hostinger ya borró variables una vez.
5. **El disparo diario: no hay que tocar nada afuera.** Va con el reloj de los recordatorios, que
   ya está prendido.

## Cómo verificarlo después del deploy
- **La página:** `retoque.com.ar/terminos` y `/privacidad` muestran el domicilio y "Última
  actualización: 16 de diciembre de 2026".
- **El mail**, al otro día después de las 9 (o el mismo día, si publicás antes de las 9):
  ```
  node scripts/reloj.mjs --env .env.produccion.local
  ```
  En "El mail diario de cobros" tiene que aparecer el día con ✓. Puede decir "salió a las 09:0x con
  N local(es)" o "no había nada que avisar". Hoy, lo más probable es lo segundo: ningún local llegó
  al día 25. Si dice ✗, al lado está el motivo. Si el día no aparece, falta `AVISOS_MAIL` o la
  `0030`.
- **El primer mail de verdad** sale el día 25 del primer local con fecha de cobro. Tiene que traer
  la misma lista que el recuadro de arriba de `/plataforma`.

## Para que sepas
- Si un día de aviso (día 25) los 3 intentos fallan, ese local no vuelve a aparecer hasta que vence
  ("vencen hoy"). En `/plataforma` sí se ve todos los días.
- El débito automático (la etapa siguiente) no se tocó.
