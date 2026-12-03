# El pase de Retoque 2: pedidos de baja guardados y reservar sin cuenta

> Para Nico. Rama `pase/retoque-2`. No necesita el dominio: los mails a clientes reales recién
> llegan el día del dominio (`docs/DIA-DEL-DOMINIO.md`), pero todo lo demás anda desde ya.

## 1. Qué trae

**Los pedidos de baja y de arrepentimiento quedan guardados (migración 0019)**
- **Al pedir:** quien pide recibe su código en el momento (`RT-BAJ-261112-K7Q2`). El código lo arma
  la base, con la fecha de Buenos Aires.
- **En la plataforma:** el equipo los ve en `/plataforma/solicitudes`, con la cuenta regresiva de
  24 horas, y los marca "respondidos". Arriba de la lista de locales hay un aviso, en rojo si falta
  poco.
- **Los topes:** 3 pedidos por hora por conexión y 3 por día con el mismo mail.
- **Aviso por mail:** si está la variable `AVISOS_MAIL`, cada pedido manda un aviso a esa casilla.

**Reservar sin cuenta (0020 y 0021, la Fase 7b)**
- **Los datos:** se reserva con nombre, WhatsApp y mail. La cuenta queda opcional.
- **El estado:** sin seña, el turno queda **confirmado al instante**. Con seña, queda pendiente
  hasta que se paga, como hasta ahora.
- **El link propio del turno:**
  - Se ve siempre en pantalla, con "Copiar" y "Guardarlo en mi WhatsApp".
  - También va en el mail.
  - Con él, el cliente ve y cancela el turno, y después deja la reseña.
  - En la base queda solo su huella, nunca el link.
- **El tope:** hasta **5 turnos por venir** por WhatsApp o por mail en cada local. No cuentan los
  cancelados ni los que ya pasaron. Aparte, un tope flojo por conexión.
- **Turnos que se pisan:** dos reservas a la vez que se pisan, aunque sea en parte, ya no entran
  las dos. Se cierra lo que había quedado abierto en octubre.

**Cancelar y devolver la seña (0021)**
- **El plazo:** cada local elige hasta cuándo se puede cancelar solo: 2, 6, 12, 24 o 48 horas
  antes ("Datos del local"; por defecto, 2). Cada turno guarda el plazo que regía al reservar.
- **Quién cancela y qué pasa con la seña:**
  - El cliente cancela a tiempo: la seña se le devuelve.
  - El local cancela: la seña se devuelve siempre.
  - El cliente pide cancelar fuera de plazo y el local acepta: el local elige si la devuelve.
- **Si se pagó por Mercado Pago:** se devuelve sola, desde la cuenta del local. Se pide con una
  clave fija por turno, así nunca se devuelve dos veces. Se marca "devuelta" recién cuando Mercado
  Pago lo confirma.
- **Si se pagó por transferencia o en efectivo:** no hay nada automático. Queda en "Señas por
  devolver" y el local la marca con "Ya la devolví".
- **Si una devolución falla:** queda "a devolver", con el motivo a la vista del local y un botón
  "Reintentar".

**"Vino", reseñas y la caja (0021)**
- **"Vino" y "No vino":** se marcan de a uno o seleccionando varios turnos. Nada se marca solo.
- **Las reseñas:** solo de un turno marcado "Vino", hasta 14 días después de la marca, con cuenta o
  con el link. Los turnos viejos que ya se podían reseñar conservan esa posibilidad.
- **La caja anota plata que entró:**
  - la seña, cuando se confirma que se pagó;
  - el saldo, con el botón nuevo **"Cobrado"** (solo donde hay caja, en Premium);
  - la devolución, como salida.
- **Lo que deja de anotar:** confirmar un turno o marcar "Vino" ya no anotan plata. Lo que ya está
  en la caja no se toca.

**De paso (las capturas del 02/12)**
- **"Marcar que vinieron":** la barra de los turnos elegidos aparece abajo de la pantalla. Arriba
  quedaba tapada por el encabezado del panel.
- **La caja en el celu:** las tarjetas de montos van de a una. De a dos, a 320 px se cortaban.

**Los términos y la privacidad**
- **Los términos:** dicen cómo se reserva sin cuenta, el plazo de cada local, cuándo se devuelve la
  seña y la regla de las reseñas.
- **La privacidad:** dice qué datos guarda un pedido de baja, qué datos guarda un turno y que el
  link no se guarda.

## 2. Antes de publicar

**Dos variables nuevas en Hostinger** (las 7 de siempre siguen igual):
| Variable | Qué es | ¿Hace falta ya? |
|---|---|---|
| `AVISOS_MAIL` | La casilla que recibe el aviso de cada pedido de baja | No: los pedidos se ven igual en la plataforma. Sin el dominio, Resend solo le entrega a la casilla de la cuenta de Resend |
| `IP_SALTOS_PROXY` | Cuántas direcciones agrega el proxy de Hostinger (para el tope por conexión) | Después de publicar: abrí `/plataforma/diag-ip` y cargá el número de "Cuántas llegan" |

## 3. El paso

```bash
cd "C:/Users/Usuario/Desktop/ANDRETTA-UNIVERSO/desarrollo-web/finos-barbers"

# 1. Copia de producción, como siempre
node scripts/respaldar-base.mjs --env .env.produccion.local

# 2. Las tres migraciones (conviven con el código de hoy: no rompen nada)
node scripts/migrate.mjs --env .env.produccion.local --produccion supabase/migrations/0019_solicitudes.sql
node scripts/migrate.mjs --env .env.produccion.local --produccion supabase/migrations/0020_reservas_sin_cuenta.sql
node scripts/migrate.mjs --env .env.produccion.local --produccion supabase/migrations/0021_cancelar_devolver_completar_y_caja.sql

# 3. El código
git fetch origin
git push origin pase/retoque-2:main
```

Cuando Hostinger termine de publicar, revisá que estén las variables y hacé la sección 4. **Recién
cuando todo ande**, corré la última:

```bash
node scripts/migrate.mjs --env .env.produccion.local --produccion supabase/migrations/0022_cerrar_puertas_viejas.sql
```

> **Por qué la 0022 va al final:** cierra las dos reglas viejas con las que el código de hoy reserva
> y cancela escribiendo directo en la tabla. Si se corriera antes de publicar, en ese rato nadie
> podría reservar.

## 4. Para revisar en vivo

**En la muestra de Roble** (no se cobra nada):
- [ ] `/roble/reservar` **sin entrar**: se ve el formulario. Reservá con tus datos: sale "¡Turno
      reservado!" y el link del turno, con "Copiar" y "Guardarlo en mi WhatsApp".
- [ ] Abrí el link: se ve el turno y el botón "Cancelar el turno". Cancelalo.
- [ ] `/roble/admin/turnos`: el turno aparece con tu nombre, "(sin cuenta)" y tu WhatsApp.
- [ ] En un turno que ya pasó: "Vino" y "No vino". Seleccioná dos: abajo de la pantalla aparece la
      barra con "Marcar que vinieron". Tocala.
- [ ] `/roble/admin/local`: el plazo para cancelar, al final de la seña.

**Los pedidos de baja:**
- [ ] `/baja`: mandá un pedido. Dice "Tu pedido quedó registrado" con el código.
- [ ] `/plataforma`: arriba, el aviso del pedido. "Ver los pedidos" → "Marcar como respondido".
- [ ] `/plataforma/diag-ip`: cargá `IP_SALTOS_PROXY` con el número que dice, y redeploy.

**En el celu y en un iPhone si podés:** la reserva, la confirmación, el link y el panel.

**La devolución de verdad** queda para el primer local con Mercado Pago conectado: una seña de
$100, cancelarla con el link y ver la devolución en Mercado Pago. Ahí también se ve qué pasa con la
comisión de Mercado Pago en una devolución.

## 5. Si algo sale mal

**Volver al código de antes** (`849f463`, sin forzar nada):
```bash
git fetch origin
git checkout -b volver 849f463
git merge -s ours origin/main -m "Volver al codigo de Retoque 1"
git push origin volver:main
git checkout ccr-21a597dc-01874p
```

- **Las migraciones 0019 a 0021** pueden quedarse: conviven con el código de antes. Lo único que
  cambia es que, mientras tanto, las reseñas piden que el turno esté marcado "Vino", y el código de
  antes no tiene ese botón.
- **Si ya corriste la 0022, hay que deshacerla:** el código de antes la necesita. En Supabase → SQL
  Editor:

```sql
create policy "turnos: el cliente reserva" on public.turnos
  for insert to authenticated
  with check (cliente_id = auth.uid() and estado = 'pendiente'
              and coalesce(sena_estado, 'pendiente') = 'pendiente'
              and mp_payment_id is null and public.local_publico(local_id));
create policy "turnos: el cliente cancela" on public.turnos
  for update to authenticated
  using (cliente_id = auth.uid())
  with check (cliente_id = auth.uid() and estado = 'cancelado');
```

## 6. Lo legal (sumar a la sección 3 de `PASE-RETOQUE.md`)

- **Las 24 horas de la Disp. 954/2025:** el texto oficial no se pudo abrir el 11/11 (los links de
  argentina.gob.ar e Infoleg que se probaron eran de otras normas). Los resúmenes de estudios
  jurídicos y de la prensa coinciden en "respuesta en 24 horas, con un código, por el mismo medio".
  - **Por eso la página lo promete como compromiso propio**, no como "requisito legal cumplido".
  - **Para el abogado:** confirmarlo con el texto del Boletín Oficial (04/09/2025), y si hay un
    plazo aparte para hacer efectiva la baja: un estudio dice 5 días hábiles, y los demás no lo
    mencionan.
- **La devolución de la seña:** la regla (a tiempo, se devuelve; fuera de plazo, decide el local)
  la fija cada local con su plazo. Confirmar que alcanza con mostrarla antes de reservar.
