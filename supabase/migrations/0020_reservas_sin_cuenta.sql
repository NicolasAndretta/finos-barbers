-- 0020_reservas_sin_cuenta.sql
-- Fase 7b: reservar un turno sin crear una cuenta (aprobada el 29/10/2026,
-- ajustada por Nico el 11 y el 12/11/2026).
--
-- QUÉ HACE
--   1. Un turno puede no tener cuenta: guarda el nombre, el WhatsApp y el mail
--      de quien reservó. Los turnos con cuenta también los guardan, así el panel
--      del local lee los datos de un solo lugar.
--   2. Cada turno tiene un link propio, para verlo y cancelarlo sin cuenta. En
--      la base se guarda solo la huella del link (sha256): con una copia de la
--      base no se puede armar el link de nadie.
--   3. Cada local elige con cuánta anticipación se puede cancelar (2, 6, 12, 24
--      o 48 horas; 2 por defecto), y cada turno guarda el plazo que regía cuando
--      se reservó: si el local lo cambia después, vale para los turnos nuevos.
--   4. reservar_turno(...): la única puerta para reservar. Controla, todo junto
--      y sin que dos reservas a la vez se puedan colar:
--        - que el servicio y el profesional sean de ese local;
--        - que el turno no se pise con otro (también si se pisan a medias: hasta
--          acá la base solo frenaba dos turnos que EMPEZABAN a la misma hora);
--        - hasta 5 turnos por venir con el mismo WhatsApp o el mismo mail, en
--          ese local. No cuentan los cancelados ni los que ya pasaron;
--        - el turno nace confirmado, o pendiente si lleva seña.
--      La llama solo el servidor de la app, que antes pone un tope por conexión.
--   5. Los datos públicos de un local (datos_del_local) suman el plazo.
--
-- CONVIVE CON EL CÓDIGO DE ANTES: la regla que deja reservar a un cliente con
-- su sesión sigue acá. La cierra la 0022, que se corre después de publicar el
-- código nuevo.
--
-- No borra datos. Es idempotente. No toca nada de la web de 369.


-- ════════════════════════════════════════════════════════════════════════════
-- 1) EL TURNO, CON O SIN CUENTA
-- ════════════════════════════════════════════════════════════════════════════
alter table public.turnos alter column cliente_id drop not null;
alter table public.turnos add column if not exists cliente_nombre text;
alter table public.turnos add column if not exists cliente_telefono text;
alter table public.turnos add column if not exists cliente_email text;
alter table public.turnos add column if not exists link_huella text;
alter table public.turnos add column if not exists cancelacion_horas integer;

comment on column public.turnos.cliente_id is
  'La cuenta de quien reservó. Vacío: reservó sin cuenta (sus datos están en cliente_nombre, cliente_telefono y cliente_email).';
comment on column public.turnos.cliente_telefono is
  'El WhatsApp de quien reservó, solo números.';
comment on column public.turnos.link_huella is
  'La huella (sha256) del link propio del turno. El link no se guarda en ningún lado: lo tiene solo el cliente.';
comment on column public.turnos.cancelacion_horas is
  'Con cuántas horas de anticipación se podía cancelar cuando se reservó. Vacío (turnos anteriores): 2.';

do $reglas$
begin
  -- Con cuenta, o con los tres datos de contacto.
  if not exists (select 1 from pg_constraint where conname = 'turnos_cliente_identificado' and conrelid = 'public.turnos'::regclass) then
    alter table public.turnos add constraint turnos_cliente_identificado
      check (cliente_id is not null
             or (cliente_nombre is not null and cliente_telefono is not null and cliente_email is not null));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'turnos_cancelacion_horas_check' and conrelid = 'public.turnos'::regclass) then
    alter table public.turnos add constraint turnos_cancelacion_horas_check
      check (cancelacion_horas is null or cancelacion_horas in (2, 6, 12, 24, 48));
  end if;
end $reglas$;

create unique index if not exists turnos_link_huella_idx on public.turnos (link_huella) where link_huella is not null;
-- Para contar rápido los turnos por venir de un mismo contacto en un local.
create index if not exists turnos_contacto_telefono_idx on public.turnos (local_id, cliente_telefono)
  where estado in ('pendiente', 'confirmado') and cliente_telefono is not null;
create index if not exists turnos_contacto_email_idx on public.turnos (local_id, lower(cliente_email))
  where estado in ('pendiente', 'confirmado') and cliente_email is not null;


-- ════════════════════════════════════════════════════════════════════════════
-- 2) EL PLAZO PARA CANCELAR, DE CADA LOCAL
-- ════════════════════════════════════════════════════════════════════════════
alter table public.locales add column if not exists cancelacion_horas integer not null default 2;

do $plazo$
begin
  if not exists (select 1 from pg_constraint where conname = 'locales_cancelacion_horas_check' and conrelid = 'public.locales'::regclass) then
    alter table public.locales add constraint locales_cancelacion_horas_check
      check (cancelacion_horas in (2, 6, 12, 24, 48));
  end if;
end $plazo$;

comment on column public.locales.cancelacion_horas is
  'Hasta cuántas horas antes el cliente puede cancelar solo (y recuperar la seña). Lo elige el local: 2, 6, 12, 24 o 48.';

-- Igual que en la 0017, más el plazo. Se borra antes de crearla porque cambia
-- lo que devuelve.
drop function if exists public.datos_del_local(text);
create function public.datos_del_local(p_slug text)
returns table (
  id uuid, slug text, nombre text, estado text, rubro text,
  nombre_corto text, lema text, descripcion text,
  direccion text, ciudad text, mapa_query text, email text,
  whatsapp text, whatsapp_mensaje text, instagram text, tiktok text,
  alias_pago text, sena_porcentaje integer, medios_pago text[],
  anticipacion_minutos integer, dias_reserva integer, zona_horaria text,
  plan text, plan_nombre text, max_profesionales integer,
  cuentas_profesionales boolean, senas boolean, resenas boolean, reportes boolean,
  tienda boolean, finanzas boolean, exportar boolean,
  acento text, logo_url text,
  cancelacion_horas integer
)
language sql stable security definer set search_path = ''
as $$
  select l.id, l.slug, l.nombre, l.estado, l.rubro,
         l.nombre_corto, l.lema, l.descripcion,
         l.direccion, l.ciudad, l.mapa_query, l.email,
         l.whatsapp, l.whatsapp_mensaje, l.instagram, l.tiktok,
         l.alias_pago, l.sena_porcentaje, l.medios_pago,
         l.anticipacion_minutos, l.dias_reserva, l.zona_horaria,
         pl.codigo, pl.nombre, pl.max_profesionales,
         pl.cuentas_profesionales, pl.senas, pl.resenas, pl.reportes,
         pl.tienda, pl.finanzas, pl.exportar,
         l.acento, l.logo_url,
         l.cancelacion_horas
    from public.locales l
    join public.planes pl on pl.codigo = l.plan
   where l.slug = lower(p_slug);
$$;
revoke all on function public.datos_del_local(text) from public, anon, authenticated, service_role;
grant execute on function public.datos_del_local(text) to anon, authenticated, service_role;


-- ════════════════════════════════════════════════════════════════════════════
-- 3) LA HUELLA DE UN LINK
-- ════════════════════════════════════════════════════════════════════════════
-- De uso interno: la usan las funciones de abajo y las de la 0021. Nadie la
-- llama desde afuera.
create or replace function public.huella_de_link(p_token text)
returns text language sql immutable set search_path = ''
as $$
  select encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');
$$;
revoke all on function public.huella_de_link(text) from public, anon, authenticated, service_role;


-- ════════════════════════════════════════════════════════════════════════════
-- 4) RESERVAR
-- ════════════════════════════════════════════════════════════════════════════
-- Los errores que la app le muestra distinto a quien reserva llevan un código
-- propio: RT001 (llegó al tope de turnos) y RT002 (el horario ya no está libre).
create or replace function public.reservar_turno(
  p_local uuid, p_barbero uuid, p_servicio uuid, p_fecha date, p_hora time, p_metodo text,
  p_cliente uuid, p_nombre text, p_telefono text, p_email text, p_token text
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_local    record;
  v_servicio record;
  v_nombre   text := btrim(regexp_replace(coalesce(p_nombre, ''), '\s+', ' ', 'g'));
  v_telefono text := regexp_replace(coalesce(p_telefono, ''), '\D', '', 'g');
  v_email    text := lower(btrim(coalesce(p_email, '')));
  v_ahora    timestamp;
  v_inicio   integer;
  v_fin      integer;
  v_sena     numeric;
  v_estado   text;
  v_id       uuid;
begin
  -- El local, abierto al público (una muestra también toma reservas, de prueba).
  select l.id, l.estado, l.sena_porcentaje, l.zona_horaria, l.cancelacion_horas into v_local
    from public.locales l where l.id = p_local;
  if not found or v_local.estado not in ('demo', 'activo') then
    raise exception 'Este local no está tomando reservas por ahora.';
  end if;

  -- El servicio y el profesional, activos y de ESE local.
  select s.precio, s.duracion_minutos into v_servicio
    from public.servicios s where s.id = p_servicio and s.local_id = p_local and s.activo;
  if not found then
    raise exception 'Ese servicio no es de este local.';
  end if;
  if not exists (select 1 from public.barberos b where b.id = p_barbero and b.local_id = p_local and b.activo) then
    raise exception 'Ese profesional no es de este local.';
  end if;
  if p_metodo is null or p_metodo not in ('mercadopago', 'transferencia') then
    raise exception 'Elegí cómo dejar la seña.';
  end if;

  -- Quién reserva.
  if char_length(v_nombre) < 2 or char_length(v_nombre) > 80 then
    raise exception 'Poné tu nombre y apellido.';
  end if;
  if char_length(v_telefono) < 8 or char_length(v_telefono) > 15 then
    raise exception 'Revisá tu WhatsApp: va con código de área, solo números.';
  end if;
  if char_length(v_email) > 200 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'Revisá el mail: no parece una dirección válida.';
  end if;
  if char_length(coalesce(p_token, '')) < 32 then
    raise exception 'Falta el link del turno.';
  end if;

  -- "Ahora", en la hora del local.
  v_ahora := now() at time zone v_local.zona_horaria;
  if p_fecha is null or p_hora is null or (p_fecha + p_hora) <= v_ahora then
    raise exception 'Ese horario ya pasó.' using errcode = 'RT002';
  end if;

  -- De acá en más, de a uno por profesional y por día: si llegan dos reservas
  -- a la vez, la segunda espera a que termine la primera y la ve guardada.
  perform pg_advisory_xact_lock(hashtextextended('turno:' || p_barbero::text || ':' || p_fecha::text, 0));

  -- Que no se pise con otro turno, tampoco a medias. En minutos desde las 00:00.
  v_inicio := extract(hour from p_hora)::integer * 60 + extract(minute from p_hora)::integer;
  v_fin := v_inicio + v_servicio.duracion_minutos;
  if exists (
    select 1
      from public.turnos t
      join public.servicios s on s.id = t.servicio_id
     where t.barbero_id = p_barbero and t.fecha = p_fecha and t.estado in ('pendiente', 'confirmado')
       and (extract(hour from t.hora)::integer * 60 + extract(minute from t.hora)::integer) < v_fin
       and (extract(hour from t.hora)::integer * 60 + extract(minute from t.hora)::integer + s.duracion_minutos) > v_inicio
  ) then
    raise exception 'El horario que elegiste ya no está libre. Elegí otro de la lista.' using errcode = 'RT002';
  end if;

  -- Hasta 5 turnos por venir con el mismo WhatsApp o el mismo mail, en este
  -- local. El WhatsApp se compara por sus últimos 10 números (con o sin el
  -- código de país es el mismo).
  if (select count(*)
        from public.turnos t
       where t.local_id = p_local and t.estado in ('pendiente', 'confirmado')
         and (t.fecha + t.hora) > v_ahora
         and (right(t.cliente_telefono, 10) = right(v_telefono, 10) or lower(t.cliente_email) = v_email)
     ) >= 5 then
    raise exception 'Ya tenés 5 turnos reservados acá. Para sumar otro, cancelá uno o escribile al local.' using errcode = 'RT001';
  end if;

  -- Con seña, queda pendiente hasta que se pague. Sin seña, confirmado.
  v_sena := round(coalesce(v_servicio.precio, 0) * v_local.sena_porcentaje / 100.0);
  v_estado := case when v_sena > 0 then 'pendiente' else 'confirmado' end;

  begin
    insert into public.turnos (local_id, cliente_id, barbero_id, servicio_id, fecha, hora, estado,
                               metodo_pago, sena_monto, sena_estado,
                               cliente_nombre, cliente_telefono, cliente_email,
                               link_huella, cancelacion_horas)
    values (p_local, p_cliente, p_barbero, p_servicio, p_fecha, p_hora, v_estado,
            p_metodo, v_sena, 'pendiente',
            v_nombre, v_telefono, v_email,
            public.huella_de_link(p_token), v_local.cancelacion_horas)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'El horario que elegiste ya no está libre. Elegí otro de la lista.' using errcode = 'RT002';
  end;

  return jsonb_build_object(
    'id', v_id, 'estado', v_estado, 'sena_monto', v_sena, 'cancelacion_horas', v_local.cancelacion_horas);
end;
$$;

-- Solo el servidor de la app.
revoke all on function public.reservar_turno(uuid, uuid, uuid, date, time, text, uuid, text, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.reservar_turno(uuid, uuid, uuid, date, time, text, uuid, text, text, text, text) to service_role;
