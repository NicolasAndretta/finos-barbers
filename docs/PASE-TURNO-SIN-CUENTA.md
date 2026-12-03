# El pase de los turnos sin cuenta desde el panel

> Para Nico. Rama `retoque/turno-sin-cuenta-panel`. Sale de `escala/retoque`: trae **todo** lo de
> la escala (y lo de Retoque 2) más lo de esta página. Si esos pases todavía no se hicieron, se
> pueden hacer juntos (§3).
>
> **Tiempo:** 10 minutos, más el chequeo en el celu.

## 1. Para qué

En una barbería casi todos los turnos entran por **WhatsApp o en el mostrador**. Hasta acá,
"Nueva reserva" en el panel solo dejaba elegir **clientes con cuenta**: el dueño no podía anotar al
que le escribió por WhatsApp. Sin esto, el panel no reemplaza la libreta.

## 2. Qué trae

- **Nueva reserva → "Sin cuenta"** (lo que abre de entrada): nombre, WhatsApp y el mail si lo
  tiene. "Con cuenta" sigue al lado, como antes.
- Al confirmar uno sin cuenta, el modal da **el link del turno** (para que el cliente lo vea y lo
  cancele solo), con **"Mandárselo por WhatsApp"** (el mensaje ya armado) y "Copiar el link".
- Sin mail no sale ningún mail. Con mail, le llega la confirmación como siempre.
- **Arreglo:** los botones de WhatsApp de la lista de turnos abrían `wa.me/1123456789`, que
  WhatsApp lee como **un número de otro país**. Ahora van a `wa.me/5491123456789`.
- **Migración 0024:** un turno sin cuenta necesita nombre y WhatsApp (antes también el mail).
  Desde la web el mail sigue siendo obligatorio.
- **Prueba nueva:** `scripts/probar-turno-a-mano.mjs`. Ya corre en `npm run probar`.

## 3. Los pasos

**Antes:** copia de seguridad (`node scripts/respaldar-base.mjs --env .env.produccion.local`).

### Si los pases de Retoque 2 y de la escala YA están hechos

1. La migración (antes de publicar; el código de antes no carga turnos sin cuenta, así que no
   rompe nada):
   ```
   node scripts/migrate.mjs --env .env.produccion.local --produccion supabase/migrations/0024_turnos_del_mostrador.sql
   ```
2. Publicar: `retoque/turno-sin-cuenta-panel` a `main` (Hostinger deploya solo).
3. Revisar que estén las variables en hPanel.

### Si NO están hechos (todo junto)

Seguí `docs/PASE-RETOQUE-2.md` con estos cambios:
1. En el paso de las migraciones, después de la `0021`, corré también la `0023` y la `0024`.
2. Publicá `retoque/turno-sin-cuenta-panel` en vez de `pase/retoque-2`.
3. La `0022`, como siempre, **al final**, después de publicar.
4. Revisá también la lista de `docs/PASE-ESCALA.md` §4.

## 4. Revisar (en el celu)

- [ ] **Panel → Turnos → Nueva Reserva:** abre en "Sin cuenta". Cargá un turno de prueba con tu
      nombre y **tu** WhatsApp, sin mail.
- [ ] Al confirmar aparece el link. Tocá **"Mandárselo por WhatsApp"**: se abre el chat **con tu
      número** y el mensaje con el link.
- [ ] Abrí el link: se ve el turno y se puede cancelar. Cancelalo.
- [ ] En la lista, el botón **WhatsApp** de ese turno abre tu chat (no uno de otro país).

## 5. Si algo sale mal

- **"Por ahora, para un turno sin cuenta hace falta también el mail":** falta la `0024`. Corréla.
- **Volver atrás:** publicar el `main` anterior. La `0024` puede quedar: solo afloja una regla que
  el código viejo no usa.
