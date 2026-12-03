-- 0021_cancelar_devolver_completar_y_caja.sql
-- Cancelar con plazo, devolver la seña, marcar que el cliente vino, las reseñas
-- por link y la caja con la plata que de verdad entró (decisiones de Nico del
-- 11 y el 12/11/2026).
--
-- QUÉ HACE
--   1. CANCELAR pasa por funciones, que controlan el plazo y la seña:
--        - El cliente (con su link o con su cuenta) cancela solo si falta más
--          que el plazo del turno. Si había pagado la seña, queda "a devolver".
--        - El local cancela cuando quiere: la seña se devuelve siempre. La
--          excepción: el cliente pidió cancelar fuera de plazo y el local
--          acepta; ahí el local elige si la devuelve.
--        - El turno guarda quién canceló y cuándo.
--   2. DEVOLVER LA SEÑA. Un estado nuevo, "a_devolver": la devolución se debe
--      y todavía no está hecha. Pasa a "devuelta" de dos maneras, y de ninguna
--      otra:
--        - Mercado Pago confirma que el pago está devuelto (devolver_pago_sena);
--        - el local anota que la devolvió él (transferencia o efectivo).
--      Si una devolución falla, sigue "a_devolver" con el motivo escrito.
--   3. "VINO": `completado_at`. Lo marca el local después del turno, igual que
--      "No vino" (una cosa o la otra). Los turnos viejos que hoy se podían
--      reseñar quedan marcados, con la fecha de esta migración.
--   4. RESEÑAS: solo de un turno marcado "vino", hasta 14 días después de esa
--      marca, una vez. Con cuenta (dejar_resena) o con el link del turno
--      (dejar_resena_por_link): la misma regla.
--   5. LA CAJA anota plata que entró, no turnos confirmados:
--        - la seña, cuando el pago queda confirmado (Mercado Pago) o cuando el
--          local confirma que la recibió (transferencia);
--        - el saldo, cuando el local marca "cobrado";
--        - la devolución de una seña, como salida.
--      Cada movimiento dice qué es (`concepto`), y no se anota dos veces.
--      Los movimientos que ya existen no se tocan. Un turno que ya tiene el
--      movimiento viejo por el precio completo no suma seña ni saldo.
--   6. turno_por_link(...): lo que muestra la página del link de un turno.
--
-- CONVIVE CON EL CÓDIGO DE ANTES. La regla que deja cancelar a un cliente con
-- su sesión sigue acá: la cierra la 0022, después de publicar el código nuevo.
--
-- No borra datos. Es idempotente. No toca nada de la web de 369.


-- ════════════════════════════════════════════════════════════════════════════
-- 1) LO NUEVO DEL TURNO
-- ════════════════════════════════════════════════════════════════════════════
alter table public.turnos add column if not exists cancelado_at timestamptz;
alter table public.turnos add column if not exists cancelado_por text;
alter table public.turnos add column if not exists cobrado_at timestamptz;
alter table public.turnos add column if not exists devolucion_pedida_at timestamptz;
alter table public.turnos add column if not exists devolucion_detalle text;
alter table public.turnos add column if not exists devolucion_hecha_at timestamptz;
alter table public.turnos add column if not exists devolucion_hecha_por uuid;

-- "Vino": solo la primera vez se marcan los turnos viejos que hoy se pueden
-- reseñar (ya pasaron, sin cancelar y sin "No vino"). Con la fecha de hoy: así
-- conservan la reseña 14 días más, que es la regla nueva.
do $completado$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'turnos' and column_name = 'completado_at') then
    alter table public.turnos add column completado_at timestamptz;
    alter table public.turnos add column completado_por uuid;
    update public.turnos t
       set completado_at = now()
      from public.locales l
     where l.id = t.local_id
       and t.estado <> 'cancelado' and not t.no_vino
       and (t.fecha + t.hora) < (now() at time zone l.zona_horaria);
  end if;
end $completado$;

-- completado_por y devolucion_hecha_por van SIN vínculo a profiles a propósito: turnos ya está
-- unido a profiles por cliente_id, y con más de un vínculo la API de la base no sabe cuál usar
-- cuando la app pide "el turno con su cliente" (profiles(...)). Son solo un registro de quién fue.
-- (Si una versión anterior de esta migración los dejó, se sacan.)
alter table public.turnos drop constraint if exists turnos_completado_por_fkey;
alter table public.turnos drop constraint if exists turnos_devolucion_hecha_por_fkey;

comment on column public.turnos.completado_at is
  'Cuándo el local marcó que el cliente vino. Vacío: no lo marcó. Sin esta marca no se puede reseñar.';
comment on column public.turnos.cobrado_at is
  'Cuándo el local marcó que cobró el saldo (el precio menos la seña pagada).';
comment on column public.turnos.cancelado_por is
  'Quién canceló: cliente (en plazo), local, o cliente_fuera_de_plazo (lo pidió el cliente tarde y el local aceptó).';
comment on column public.turnos.devolucion_detalle is
  'Qué pasa con la devolución de la seña, en palabras para el local (en curso, por qué falló, quién la hace).';

alter table public.turnos drop constraint if exists turnos_sena_estado_check;
alter table public.turnos add constraint turnos_sena_estado_check
  check (sena_estado in ('pendiente', 'pagada', 'a_devolver', 'devuelta'));

do $reglas$
begin
  if not exists (select 1 from pg_constraint where conname = 'turnos_cancelado_por_check' and conrelid = 'public.turnos'::regclass) then
    alter table public.turnos add constraint turnos_cancelado_por_check
      check (cancelado_por is null or cancelado_por in ('cliente', 'local', 'cliente_fuera_de_plazo'));
  end if;
  -- "Vino" y "No vino" a la vez no existe.
  if not exists (select 1 from pg_constraint where conname = 'turnos_vino_o_no_vino' and conrelid = 'public.turnos'::regclass) then
    alter table public.turnos add constraint turnos_vino_o_no_vino
      check (not (no_vino and completado_at is not null));
  end if;
end $reglas$;

-- Para la lista de "señas por devolver" de cada local.
create index if not exists turnos_a_devolver_idx on public.turnos (local_id) where sena_estado = 'a_devolver';


-- ════════════════════════════════════════════════════════════════════════════
-- 2) LA CAJA: QUÉ ES CADA MOVIMIENTO DE UN TURNO
-- ════════════════════════════════════════════════════════════════════════════
alter table public.transacciones add column if not exists concepto text;

do $concepto$
begin
  if not exists (select 1 from pg_constraint where conname = 'transacciones_concepto_check' and conrelid = 'public.transacciones'::regclass) then
    alter table public.transacciones add constraint transacciones_concepto_check
      check (concepto is null or concepto in ('sena', 'saldo', 'devolucion_sena'));
  end if;
end $concepto$;

comment on column public.transacciones.concepto is
  'En un movimiento de un turno, qué es: sena, saldo o devolucion_sena. Vacío: cargado a mano, de un pedido, o un turno anterior (anotado entero al confirmarlo).';

-- Una seña, un saldo y una devolución por turno, como mucho.
create unique index if not exists transacciones_turno_concepto_idx
  on public.transacciones (turno_id, concepto) where turno_id is not null and concepto is not null;

-- Anota en la caja un movimiento de un turno, si corresponde. Devuelve si anotó.
--   sena             entra la seña (su monto);
--   saldo            entra lo que falta: el precio menos la seña pagada;
--   devolucion_sena  sale la seña, solo si antes había entrado.
-- No anota dos veces lo mismo, ni suma a un turno que ya está anotado entero
-- (lo que se hacía antes de esta migración).
-- `p_por`: quién lo hizo; vacío cuando lo anota el sistema.
create or replace function public.caja_del_turno(p_turno uuid, p_concepto text, p_por uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  t record;
  v_monto numeric;
  v_tipo text := 'ingreso';
  v_texto text;
  v_filas integer;
begin
  select tu.id, tu.local_id, tu.sena_monto, tu.sena_estado, tu.metodo_pago, tu.mp_payment_id,
         s.nombre as servicio, s.precio,
         coalesce(nullif(btrim(tu.cliente_nombre), ''),
                  nullif(btrim(concat_ws(' ', p.nombre, p.apellido)), ''), 'Cliente') as cliente,
         (now() at time zone l.zona_horaria)::date as hoy
    into t
    from public.turnos tu
    join public.servicios s on s.id = tu.servicio_id
    join public.locales l on l.id = tu.local_id
    left join public.profiles p on p.id = tu.cliente_id
   where tu.id = p_turno;
  if not found then
    return false;
  end if;

  if p_concepto in ('sena', 'saldo') then
    -- Ya está anotado entero, a la antigua: sumarle sería contarlo dos veces.
    if exists (select 1 from public.transacciones x
                where x.turno_id = p_turno and x.concepto is null and x.origen = 'turno' and x.tipo = 'ingreso') then
      return false;
    end if;
  end if;

  if p_concepto = 'sena' then
    v_monto := coalesce(t.sena_monto, 0);
    v_texto := 'Seña: ' || t.cliente || ' — ' || t.servicio
            || case when t.mp_payment_id is not null then ' (Mercado Pago)' else ' (transferencia o efectivo)' end;
  elsif p_concepto = 'saldo' then
    v_monto := coalesce(t.precio, 0)
             - case when t.sena_estado = 'pagada' then coalesce(t.sena_monto, 0) else 0 end;
    v_texto := 'Saldo: ' || t.cliente || ' — ' || t.servicio;
  elsif p_concepto = 'devolucion_sena' then
    if not exists (select 1 from public.transacciones x where x.turno_id = p_turno and x.concepto = 'sena') then
      return false;
    end if;
    v_tipo := 'egreso';
    v_monto := coalesce(t.sena_monto, 0);
    v_texto := 'Devolución de seña: ' || t.cliente || ' — ' || t.servicio;
  else
    raise exception 'Concepto de caja desconocido: %', p_concepto;
  end if;
  if v_monto <= 0 then
    return false;
  end if;

  insert into public.transacciones (local_id, tipo, categoria, monto, descripcion, fecha, origen, turno_id, concepto, created_by)
  values (t.local_id, v_tipo, 'servicios', v_monto, v_texto, t.hoy, 'turno', p_turno, p_concepto, p_por)
  on conflict (turno_id, concepto) where turno_id is not null and concepto is not null do nothing;
  get diagnostics v_filas = row_count;
  return v_filas > 0;
end;
$$;

-- Solo el servidor (y las funciones de abajo, que corren como su dueño).
revoke all on function public.caja_del_turno(uuid, text, uuid) from public, anon, authenticated, service_role;
grant execute on function public.caja_del_turno(uuid, text, uuid) to service_role;


-- ════════════════════════════════════════════════════════════════════════════
-- 3) LA SEÑA: PAGADA, A DEVOLVER, DEVUELTA
-- ════════════════════════════════════════════════════════════════════════════

-- a. La seña quedó cobrada por Mercado Pago (pago ya verificado por el
--    servidor). Igual que en la 0011, más dos cosas: entra a la caja, y si el
--    turno ya estaba cancelado queda "a devolver" (el cliente pagó algo que no
--    va a usar) en vez de solo dejar un aviso en el registro.
create or replace function public.confirmar_pago_sena(p_local uuid, p_turno uuid, p_pago text, p_monto numeric)
returns text language plpgsql security invoker set search_path = ''
as $$
declare
  t record;
begin
  select id, estado, sena_estado, sena_monto into t
    from public.turnos
   where id = p_turno and local_id = p_local
     for update;
  if not found then return 'no_existe'; end if;
  if t.sena_estado in ('pagada', 'a_devolver') then return 'ya_estaba'; end if;
  if t.sena_estado = 'devuelta' then return 'ya_devuelta'; end if;
  if abs(coalesce(t.sena_monto, 0) - p_monto) > 1 then return 'monto_distinto'; end if;

  if t.estado = 'cancelado' then
    update public.turnos
       set sena_estado = 'a_devolver',
           mp_payment_id = p_pago,
           devolucion_pedida_at = now(),
           devolucion_detalle = 'El pago entró después de cancelar el turno: hay que devolverlo.'
     where id = p_turno;
    perform public.caja_del_turno(p_turno, 'sena', null);
    return 'pagada_turno_cancelado';
  end if;

  update public.turnos
     set sena_estado = 'pagada',
         mp_payment_id = p_pago,
         estado = case when estado = 'pendiente' then 'confirmado' else estado end
   where id = p_turno;
  perform public.caja_del_turno(p_turno, 'sena', null);
  return 'confirmada';
end;
$$;

-- b. Mercado Pago confirma que la seña está devuelta (la pidió la app al
--    cancelar, o la hizo el local desde su Mercado Pago). Es lo único que la
--    marca "devuelta" cuando se pagó por Mercado Pago. El turno no se toca.
create or replace function public.devolver_pago_sena(p_local uuid, p_turno uuid, p_pago text)
returns text language plpgsql security invoker set search_path = ''
as $$
declare
  t record;
begin
  select id, sena_estado, mp_payment_id into t
    from public.turnos
   where id = p_turno and local_id = p_local
     for update;
  if not found then return 'no_existe'; end if;
  if t.sena_estado = 'devuelta' then return 'ya_estaba'; end if;
  -- Solo se devuelve el pago con el que se confirmó la seña.
  if t.sena_estado not in ('pagada', 'a_devolver') or t.mp_payment_id is distinct from p_pago then
    return 'no_corresponde';
  end if;

  update public.turnos
     set sena_estado = 'devuelta',
         devolucion_pedida_at = coalesce(devolucion_pedida_at, now()),
         devolucion_hecha_at = now(),
         devolucion_detalle = 'Devuelta por Mercado Pago.'
   where id = p_turno;
  perform public.caja_del_turno(p_turno, 'devolucion_sena', null);
  return 'devuelta';
end;
$$;

-- c. El servidor anota qué pasó con una devolución que no salió (o que sigue en
--    curso). No cambia el estado: sigue "a_devolver".
create or replace function public.anotar_devolucion(p_local uuid, p_turno uuid, p_detalle text)
returns void language sql security invoker set search_path = ''
as $$
  update public.turnos
     set devolucion_detalle = left(btrim(coalesce(p_detalle, '')), 300)
   where id = p_turno and local_id = p_local and sena_estado = 'a_devolver';
$$;

-- d. El local confirma que recibió la seña (transferencia o efectivo): queda
--    pagada, el turno confirmado, y la plata entra a la caja. Todo junto.
create or replace function public.confirmar_sena_manual(p_turno uuid)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  t record;
begin
  select id, local_id, estado, sena_estado into t
    from public.turnos where id = p_turno for update;
  if not found or not public.puede_operar_privado(t.local_id) then
    raise exception 'No tenés permiso para cambiar este turno.' using errcode = '42501';
  end if;
  if t.sena_estado = 'pagada' then return 'ya_estaba'; end if;
  if t.sena_estado in ('a_devolver', 'devuelta') then
    raise exception 'La seña de este turno ya se devolvió o está por devolverse.';
  end if;
  if t.estado = 'cancelado' then
    raise exception 'El turno está cancelado.';
  end if;

  update public.turnos
     set sena_estado = 'pagada',
         estado = case when estado = 'pendiente' then 'confirmado' else estado end
   where id = p_turno;
  perform public.caja_del_turno(p_turno, 'sena', auth.uid());
  return 'confirmada';
end;
$$;

-- e. El local anota que devolvió la seña él mismo (por transferencia, en
--    efectivo o por otro medio). Sale de la caja.
create or replace function public.marcar_sena_devuelta(p_turno uuid)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  t record;
begin
  select id, local_id, sena_estado into t
    from public.turnos where id = p_turno for update;
  if not found or not public.puede_operar_privado(t.local_id) then
    raise exception 'No tenés permiso para cambiar este turno.' using errcode = '42501';
  end if;
  if t.sena_estado = 'devuelta' then return 'ya_estaba'; end if;
  if t.sena_estado <> 'a_devolver' then
    raise exception 'Este turno no tiene una seña por devolver.';
  end if;

  update public.turnos
     set sena_estado = 'devuelta',
         devolucion_hecha_at = now(),
         devolucion_hecha_por = auth.uid(),
         devolucion_detalle = 'La devolvió el local.'
   where id = p_turno;
  perform public.caja_del_turno(p_turno, 'devolucion_sena', auth.uid());
  return 'devuelta';
end;
$$;


-- ════════════════════════════════════════════════════════════════════════════
-- 4) CANCELAR
-- ════════════════════════════════════════════════════════════════════════════

-- De uso interno: cancela y deja la seña como corresponde. Lo llaman las tres
-- funciones de abajo, que antes revisan quién es y si puede.
--   p_devolver: si la seña pagada se devuelve.
-- Devuelve qué pasó con la seña: a_devolver, no_se_devuelve o sin_pagar.
create or replace function public.cancelar_turno_interno(p_turno uuid, p_por text, p_devolver boolean)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  t record;
  v_sena text;
begin
  select id, estado, sena_estado, sena_monto, mp_payment_id into t
    from public.turnos where id = p_turno for update;
  if not found then
    raise exception 'Turno no encontrado.';
  end if;
  if t.estado = 'cancelado' then
    return 'ya_estaba';
  end if;

  v_sena := case
    when t.sena_estado = 'pagada' and coalesce(t.sena_monto, 0) > 0 and p_devolver then 'a_devolver'
    when t.sena_estado = 'pagada' and coalesce(t.sena_monto, 0) > 0 then 'no_se_devuelve'
    else 'sin_pagar'
  end;

  update public.turnos
     set estado = 'cancelado',
         cancelado_at = now(),
         cancelado_por = p_por,
         sena_estado = case when v_sena = 'a_devolver' then 'a_devolver' else sena_estado end,
         devolucion_pedida_at = case when v_sena = 'a_devolver' then now() else devolucion_pedida_at end,
         devolucion_detalle = case
           when v_sena = 'a_devolver' and t.mp_payment_id is not null then 'Devolución por Mercado Pago: en curso.'
           when v_sena = 'a_devolver' then 'La devuelve el local: se pagó por transferencia o en efectivo.'
           when v_sena = 'no_se_devuelve' then 'Cancelado fuera de plazo: el local no devuelve la seña.'
           else devolucion_detalle
         end
   where id = p_turno;
  return v_sena;
end;
$$;
revoke all on function public.cancelar_turno_interno(uuid, text, boolean) from public, anon, authenticated, service_role;

-- ¿Todavía se puede cancelar solo? Falta más que el plazo del turno, en la hora
-- del local. Un turno de antes (sin plazo guardado): 2 horas.
create or replace function public.turno_en_plazo(p_fecha date, p_hora time, p_horas integer, p_zona text)
returns boolean language sql stable set search_path = ''
as $$
  select (p_fecha + p_hora) - make_interval(hours => coalesce(p_horas, 2)) > (now() at time zone p_zona);
$$;
revoke all on function public.turno_en_plazo(date, time, integer, text) from public, anon, authenticated, service_role;

-- a. El cliente, con el link de su turno. La llama el servidor de la app.
--    RT003: ya pasó el plazo (la página le muestra el WhatsApp del local).
create or replace function public.cancelar_por_link(p_token text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  t record;
  v_sena text;
begin
  select tu.id, tu.local_id, tu.estado, tu.fecha, tu.hora, tu.cancelacion_horas, l.zona_horaria into t
    from public.turnos tu join public.locales l on l.id = tu.local_id
   where tu.link_huella = public.huella_de_link(p_token);
  if not found then
    raise exception 'Ese link no es de ningún turno.';
  end if;
  if t.estado <> 'cancelado' then
    if (t.fecha + t.hora) <= (now() at time zone t.zona_horaria) then
      raise exception 'Ese turno ya pasó: no se puede cancelar.' using errcode = 'RT003';
    end if;
    if not public.turno_en_plazo(t.fecha, t.hora, t.cancelacion_horas, t.zona_horaria) then
      raise exception 'Ya pasó el plazo para cancelar este turno desde acá. Escribile al local.' using errcode = 'RT003';
    end if;
  end if;
  v_sena := public.cancelar_turno_interno(t.id, 'cliente', true);
  return jsonb_build_object('turno', t.id, 'local', t.local_id, 'sena', v_sena);
end;
$$;
revoke all on function public.cancelar_por_link(text) from public, anon, authenticated, service_role;
grant execute on function public.cancelar_por_link(text) to service_role;

-- b. El cliente, con su cuenta: un turno suyo.
create or replace function public.cancelar_turno_propio(p_turno uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  t record;
  v_sena text;
begin
  select tu.id, tu.local_id, tu.estado, tu.fecha, tu.hora, tu.cancelacion_horas, l.zona_horaria into t
    from public.turnos tu join public.locales l on l.id = tu.local_id
   where tu.id = p_turno and tu.cliente_id = auth.uid();
  if not found then
    raise exception 'Ese turno no es tuyo.' using errcode = '42501';
  end if;
  if t.estado <> 'cancelado' then
    if (t.fecha + t.hora) <= (now() at time zone t.zona_horaria) then
      raise exception 'Ese turno ya pasó: no se puede cancelar.' using errcode = 'RT003';
    end if;
    if not public.turno_en_plazo(t.fecha, t.hora, t.cancelacion_horas, t.zona_horaria) then
      raise exception 'Ya pasó el plazo para cancelar este turno desde acá. Escribile al local.' using errcode = 'RT003';
    end if;
  end if;
  v_sena := public.cancelar_turno_interno(t.id, 'cliente', true);
  return jsonb_build_object('turno', t.id, 'local', t.local_id, 'sena', v_sena);
end;
$$;
revoke all on function public.cancelar_turno_propio(uuid) from public, anon, authenticated, service_role;
grant execute on function public.cancelar_turno_propio(uuid) to authenticated, service_role;

-- c. El local. Dos motivos:
--      local                    lo cancela el local: la seña se devuelve siempre.
--      cliente_fuera_de_plazo   lo pidió el cliente cuando ya no podía cancelar
--                               solo, y el local acepta: el local elige si
--                               devuelve la seña (p_devolver).
--    Si el cliente todavía estaba en plazo, la seña se devuelve igual: es lo
--    que le hubiera tocado cancelando él.
create or replace function public.cancelar_turno_local(p_turno uuid, p_motivo text, p_devolver boolean)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  t record;
  v_fuera boolean;
  v_sena text;
begin
  select tu.id, tu.local_id, tu.fecha, tu.hora, tu.cancelacion_horas, l.zona_horaria into t
    from public.turnos tu join public.locales l on l.id = tu.local_id
   where tu.id = p_turno;
  if not found or not public.puede_operar_privado(t.local_id) then
    raise exception 'No tenés permiso para cancelar este turno.' using errcode = '42501';
  end if;
  if p_motivo is null or p_motivo not in ('local', 'cliente_fuera_de_plazo') then
    raise exception 'Decí quién cancela el turno.';
  end if;
  v_fuera := p_motivo = 'cliente_fuera_de_plazo'
             and not public.turno_en_plazo(t.fecha, t.hora, t.cancelacion_horas, t.zona_horaria);
  v_sena := public.cancelar_turno_interno(
    t.id,
    case when v_fuera then 'cliente_fuera_de_plazo' else 'local' end,
    case when v_fuera then coalesce(p_devolver, false) else true end);
  return jsonb_build_object('turno', t.id, 'local', t.local_id, 'sena', v_sena);
end;
$$;
revoke all on function public.cancelar_turno_local(uuid, text, boolean) from public, anon, authenticated, service_role;
grant execute on function public.cancelar_turno_local(uuid, text, boolean) to authenticated, service_role;


-- ════════════════════════════════════════════════════════════════════════════
-- 5) "VINO" Y "NO VINO"
-- ════════════════════════════════════════════════════════════════════════════
-- Marca uno o varios turnos (los que el local eligió, hasta 200): vino, no_vino
-- o ninguna (saca la marca). Solo quien opera el local, en turnos que ya
-- empezaron y no se cancelaron. Devuelve cuántos marcó: los que no cumplen se
-- saltean, no frenan a los demás.
create or replace function public.marcar_asistencia(p_turnos uuid[], p_marca text)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_filas integer;
begin
  if p_marca is null or p_marca not in ('vino', 'no_vino', 'ninguna') then
    raise exception 'La marca tiene que ser vino, no_vino o ninguna.';
  end if;
  if p_turnos is null or coalesce(array_length(p_turnos, 1), 0) = 0 then
    return 0;
  end if;
  if array_length(p_turnos, 1) > 200 then
    raise exception 'Son demasiados turnos juntos (hasta 200).';
  end if;

  update public.turnos t
     set completado_at = case when p_marca = 'vino' then coalesce(t.completado_at, now()) end,
         completado_por = case when p_marca = 'vino' then coalesce(t.completado_por, auth.uid()) end,
         no_vino = (p_marca = 'no_vino')
    from public.locales l
   where l.id = t.local_id
     and t.id = any (p_turnos)
     and public.puede_operar_privado(t.local_id)
     and t.estado <> 'cancelado'
     and (t.fecha + t.hora) <= (now() at time zone l.zona_horaria);
  get diagnostics v_filas = row_count;
  return v_filas;
end;
$$;
revoke all on function public.marcar_asistencia(uuid[], text) from public, anon, authenticated, service_role;
grant execute on function public.marcar_asistencia(uuid[], text) to authenticated, service_role;


-- ════════════════════════════════════════════════════════════════════════════
-- 6) "COBRADO": EL SALDO ENTRA A LA CAJA
-- ════════════════════════════════════════════════════════════════════════════
-- p_cobrado = true: el local cobró lo que faltaba (el precio menos la seña
-- pagada). false: fue un error, se saca la marca y el movimiento.
create or replace function public.cobrar_saldo_turno(p_turno uuid, p_cobrado boolean)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  t record;
begin
  select id, local_id, estado, cobrado_at into t
    from public.turnos where id = p_turno for update;
  if not found or not public.puede_operar_privado(t.local_id) then
    raise exception 'No tenés permiso para cambiar este turno.' using errcode = '42501';
  end if;

  if coalesce(p_cobrado, true) then
    if t.estado = 'cancelado' then
      raise exception 'Un turno cancelado no se cobra.';
    end if;
    if t.cobrado_at is not null then return 'ya_estaba'; end if;
    update public.turnos set cobrado_at = now() where id = p_turno;
    perform public.caja_del_turno(p_turno, 'saldo', auth.uid());
    return 'cobrado';
  end if;

  if t.cobrado_at is null then return 'ya_estaba'; end if;
  delete from public.transacciones where turno_id = p_turno and concepto = 'saldo';
  update public.turnos set cobrado_at = null where id = p_turno;
  return 'sin_cobrar';
end;
$$;
revoke all on function public.cobrar_saldo_turno(uuid, boolean) from public, anon, authenticated, service_role;
grant execute on function public.cobrar_saldo_turno(uuid, boolean) to authenticated, service_role;


-- ════════════════════════════════════════════════════════════════════════════
-- 7) RESEÑAS VERIFICADAS: SOLO DE UN TURNO AL QUE VINO
-- ════════════════════════════════════════════════════════════════════════════

-- De uso interno: la regla, una sola para la cuenta y para el link.
create or replace function public.resena_de_turno(p_turno uuid, p_rating integer, p_texto text, p_cliente uuid, p_nombre text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  t record;
  v_id uuid;
  v_texto text := btrim(coalesce(p_texto, ''));
begin
  select id, local_id, estado, no_vino, completado_at into t
    from public.turnos where id = p_turno;
  if not found then
    raise exception 'Turno no encontrado.';
  end if;
  if not public.plan_permite(t.local_id, 'resenas') then
    raise exception 'Este local no tiene reseñas.';
  end if;
  if t.estado = 'cancelado' or t.no_vino or t.completado_at is null then
    raise exception 'La reseña se deja después del turno, cuando el local marca que fuiste.';
  end if;
  if now() > t.completado_at + interval '14 days' then
    raise exception 'Ya pasaron los 14 días para dejar la reseña de este turno.';
  end if;
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'Elegí de 1 a 5 estrellas.';
  end if;
  if char_length(v_texto) < 3 or char_length(v_texto) > 500 then
    raise exception 'Contá en pocas palabras cómo te fue (hasta 500 letras).';
  end if;
  begin
    insert into public.resenas (local_id, turno_id, cliente_id, nombre, texto, rating, visible, orden)
    values (t.local_id, t.id, p_cliente, coalesce(nullif(btrim(p_nombre), ''), 'Cliente'), v_texto, p_rating, true, 0)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'Ya dejaste tu reseña de ese turno.';
  end;
  return v_id;
end;
$$;
revoke all on function public.resena_de_turno(uuid, integer, text, uuid, text) from public, anon, authenticated, service_role;

-- "Juan Pérez" → "Juan P.": el nombre que se muestra en la web.
create or replace function public.nombre_para_resena(p_nombre text)
returns text language sql immutable set search_path = ''
as $$
  select case
           when n = '' then null
           when position(' ' in n) = 0 then n
           -- la primera palabra, y la inicial de la última
           else split_part(n, ' ', 1) || ' ' || upper(left(reverse(split_part(reverse(n), ' ', 1)), 1)) || '.'
         end
    from (select btrim(regexp_replace(coalesce(p_nombre, ''), '\s+', ' ', 'g')) as n) x;
$$;
revoke all on function public.nombre_para_resena(text) from public, anon, authenticated, service_role;

-- a. Con cuenta: un turno suyo. El nombre sale de su perfil, como hasta ahora.
create or replace function public.dejar_resena(p_turno uuid, p_rating integer, p_texto text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_nombre text;
begin
  if auth.uid() is null then
    raise exception 'Entrá con tu cuenta para dejar una reseña.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.turnos t where t.id = p_turno and t.cliente_id = auth.uid()) then
    raise exception 'Ese turno no es tuyo.' using errcode = '42501';
  end if;
  select btrim(concat_ws(' ', nullif(btrim(p.nombre), ''),
                         case when nullif(btrim(p.apellido), '') is not null then upper(left(btrim(p.apellido), 1)) || '.' end))
    into v_nombre
    from public.profiles p where p.id = auth.uid();
  return public.resena_de_turno(p_turno, p_rating, p_texto, auth.uid(), v_nombre);
end;
$$;
revoke all on function public.dejar_resena(uuid, integer, text) from public, anon, authenticated, service_role;
grant execute on function public.dejar_resena(uuid, integer, text) to authenticated, service_role;

-- b. Con el link del turno. La llama el servidor de la app.
create or replace function public.dejar_resena_por_link(p_token text, p_rating integer, p_texto text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  t record;
begin
  select tu.id, tu.cliente_id, tu.cliente_nombre,
         btrim(concat_ws(' ', p.nombre, p.apellido)) as del_perfil
    into t
    from public.turnos tu left join public.profiles p on p.id = tu.cliente_id
   where tu.link_huella = public.huella_de_link(p_token);
  if not found then
    raise exception 'Ese link no es de ningún turno.';
  end if;
  return public.resena_de_turno(
    t.id, p_rating, p_texto, t.cliente_id,
    public.nombre_para_resena(coalesce(nullif(btrim(t.cliente_nombre), ''), t.del_perfil)));
end;
$$;
revoke all on function public.dejar_resena_por_link(text, integer, text) from public, anon, authenticated, service_role;
grant execute on function public.dejar_resena_por_link(text, integer, text) to service_role;


-- ════════════════════════════════════════════════════════════════════════════
-- 8) LO QUE MUESTRA LA PÁGINA DEL LINK DE UN TURNO
-- ════════════════════════════════════════════════════════════════════════════
-- La llama el servidor de la app. Si el link no es de ningún turno, nada.
create or replace function public.turno_por_link(p_token text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
           'id', t.id,
           'local_id', t.local_id,
           'estado', t.estado,
           'fecha', t.fecha,
           'hora', to_char(t.hora, 'HH24:MI'),
           'servicio', s.nombre,
           'precio', s.precio,
           'duracion', s.duracion_minutos,
           'profesional', btrim(concat_ws(' ', b.nombre, b.apellido)),
           'cliente', coalesce(nullif(btrim(t.cliente_nombre), ''), btrim(concat_ws(' ', p.nombre, p.apellido))),
           'metodo_pago', t.metodo_pago,
           'sena_monto', t.sena_monto,
           'sena_estado', t.sena_estado,
           'sena_por_mercadopago', t.mp_payment_id is not null,
           'cancelacion_horas', coalesce(t.cancelacion_horas, 2),
           'cancelado_por', t.cancelado_por,
           'ya_paso', (t.fecha + t.hora) <= (now() at time zone l.zona_horaria),
           'en_plazo', public.turno_en_plazo(t.fecha, t.hora, t.cancelacion_horas, l.zona_horaria),
           'vino', t.completado_at is not null,
           'no_vino', t.no_vino,
           'resenado', exists (select 1 from public.resenas r where r.turno_id = t.id),
           'puede_resenar', t.completado_at is not null and not t.no_vino and t.estado <> 'cancelado'
                            and now() <= t.completado_at + interval '14 days'
                            and public.plan_permite(t.local_id, 'resenas')
                            and not exists (select 1 from public.resenas r where r.turno_id = t.id))
    from public.turnos t
    join public.locales l on l.id = t.local_id
    join public.servicios s on s.id = t.servicio_id
    join public.barberos b on b.id = t.barbero_id
    left join public.profiles p on p.id = t.cliente_id
   where t.link_huella = public.huella_de_link(p_token);
$$;
revoke all on function public.turno_por_link(text) from public, anon, authenticated, service_role;
grant execute on function public.turno_por_link(text) to service_role;


-- ════════════════════════════════════════════════════════════════════════════
-- 9) QUIÉN PUEDE USAR LAS FUNCIONES DE LA SEÑA
-- ════════════════════════════════════════════════════════════════════════════
-- Las que aplican un pago verificado y anotan una devolución: solo el servidor
-- (como en la 0011). Las dos del local: con su sesión; adentro revisan que
-- opere ese local.
do $permisos$
declare f text;
begin
  foreach f in array array[
    'public.confirmar_pago_sena(uuid, uuid, text, numeric)',
    'public.devolver_pago_sena(uuid, uuid, text)',
    'public.anotar_devolucion(uuid, uuid, text)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
  foreach f in array array[
    'public.confirmar_sena_manual(uuid)',
    'public.marcar_sena_devuelta(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $permisos$;
