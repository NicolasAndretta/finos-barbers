-- 0027_recordatorio_por_mail.sql — El recordatorio automático por mail, 24 horas antes.
--
-- Lo que más baja los turnos perdidos es recordarlos el día antes. La 0025 le
-- dio al local la lista para mandarlo a mano por WhatsApp; esto lo manda solo,
-- por mail, a todos los planes. Trae dos botones: "Voy" (el local ve que el
-- cliente confirmó) y "No puedo ir" (lo cancela desde su link, dentro del plazo,
-- y el horario queda libre).
--
-- QUÉ HACE
--   1. turnos, cuatro columnas:
--        recordatorio_mail_at      cuándo salió el mail (vacío: no salió).
--        recordatorio_intentos     cuántas veces se intentó (se corta a las 3).
--        recordatorio_huella       la huella del link que va en ese mail. El
--                                  link de la reserva no está guardado en
--                                  ningún lado (solo su huella), así que el
--                                  recordatorio lleva uno nuevo. Los dos sirven.
--        asistencia_confirmada_at  cuándo el cliente tocó "Voy".
--   2. Las tres funciones del link (turno_por_link, cancelar_por_link,
--      dejar_resena_por_link) aceptan también el link del recordatorio.
--      turno_por_link suma "va" (si confirmó).
--   3. confirmar_asistencia_por_link(token): el "Voy".
--   4. tomar_recordatorios(llave, tope): los turnos que tocan, marcados en el
--      momento para que nadie más los tome, cada uno con su link nuevo. Si el
--      mail no sale, recordatorio_no_salio(turnos) los devuelve a la cola.
--      Cuáles tocan: de un local activo, pendientes o confirmados, con mail,
--      que empiezan dentro de las próximas 24 horas, y reservados con más de
--      24 horas de anticipación (al que reservó hace un rato le acaba de llegar
--      el mail de la reserva).
--   5. El reloj: cada 10 minutos la base le pide a la app que los mande
--      (pg_net, a /api/recordatorios, con una llave que vive en el Vault de la
--      base y no sale de ahí). Arranca APAGADO: se prende con
--        select public.prender_recordatorios('https://<la dirección de la app>');
--      y se apaga con
--        select public.prender_recordatorios(null);
--      Además, la app no manda nada si no tiene MAIL_REMITENTE (el mail de un
--      dominio verificado en Resend): hasta que esté el dominio, no sale nada.
--      Y todas las noches se borra el registro del reloj de más de 14 días.
--
-- Cuándo se corre: ANTES de publicar el código de la rama. El código de antes
-- no usa nada de esto, y las funciones del link siguen aceptando los links de
-- siempre: correrla antes no rompe nada.
--
-- No borra ni cambia datos. Es idempotente. No toca nada de la web de 369.


-- ════════════════════════════════════════════════════════════════════════════
-- 1) LAS MARCAS DEL TURNO
-- ════════════════════════════════════════════════════════════════════════════
alter table public.turnos add column if not exists recordatorio_mail_at timestamptz;
alter table public.turnos add column if not exists recordatorio_intentos smallint not null default 0;
alter table public.turnos add column if not exists recordatorio_huella text;
alter table public.turnos add column if not exists asistencia_confirmada_at timestamptz;

comment on column public.turnos.recordatorio_mail_at is
  'Cuándo salió el mail de recordatorio (24 horas antes). Vacío: no salió.';
comment on column public.turnos.recordatorio_intentos is
  'Cuántas veces se intentó mandar el recordatorio por mail. A las 3 no se intenta más.';
comment on column public.turnos.recordatorio_huella is
  'La huella (sha256) del link que va en el mail de recordatorio. Sirve igual que el de la reserva.';
comment on column public.turnos.asistencia_confirmada_at is
  'Cuándo el cliente confirmó que va (el botón "Voy" del recordatorio). Vacío: no confirmó.';

create unique index if not exists turnos_recordatorio_huella_idx
  on public.turnos (recordatorio_huella) where recordatorio_huella is not null;
-- Para que el reloj encuentre rápido los que faltan recordar.
create index if not exists turnos_por_recordar_idx
  on public.turnos (fecha) where recordatorio_mail_at is null and estado in ('pendiente', 'confirmado');


-- ════════════════════════════════════════════════════════════════════════════
-- 2) EL LINK DEL TURNO ACEPTA TAMBIÉN EL DEL RECORDATORIO
-- ════════════════════════════════════════════════════════════════════════════
-- Iguales a las de la 0021, salvo el "where" (y "va" en turno_por_link).

create or replace function public.cancelar_por_link(p_token text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  t record;
  v_sena text;
begin
  select tu.id, tu.local_id, tu.estado, tu.fecha, tu.hora, tu.cancelacion_horas, l.zona_horaria into t
    from public.turnos tu join public.locales l on l.id = tu.local_id
   where public.huella_de_link(p_token) in (tu.link_huella, tu.recordatorio_huella);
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
   where public.huella_de_link(p_token) in (tu.link_huella, tu.recordatorio_huella);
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
           'va', t.asistencia_confirmada_at is not null,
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
   where public.huella_de_link(p_token) in (t.link_huella, t.recordatorio_huella);
$$;
revoke all on function public.turno_por_link(text) from public, anon, authenticated, service_role;
grant execute on function public.turno_por_link(text) to service_role;


-- ════════════════════════════════════════════════════════════════════════════
-- 3) "VOY": EL CLIENTE CONFIRMA QUE VA
-- ════════════════════════════════════════════════════════════════════════════
-- Con el link del turno (el de la reserva o el del recordatorio). La llama el
-- servidor de la app. Tocarlo dos veces no cambia la hora de la primera.
create or replace function public.confirmar_asistencia_por_link(p_token text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  t record;
  v_cuando timestamptz;
begin
  select tu.id, tu.local_id, tu.estado, tu.fecha, tu.hora, l.zona_horaria into t
    from public.turnos tu join public.locales l on l.id = tu.local_id
   where public.huella_de_link(p_token) in (tu.link_huella, tu.recordatorio_huella)
     for update of tu;
  if not found then
    raise exception 'Ese link no es de ningún turno.';
  end if;
  if t.estado = 'cancelado' then
    raise exception 'Este turno está cancelado.';
  end if;
  if (t.fecha + t.hora) <= (now() at time zone t.zona_horaria) then
    raise exception 'Ese turno ya pasó.';
  end if;
  update public.turnos set asistencia_confirmada_at = coalesce(asistencia_confirmada_at, now())
   where id = t.id
  returning asistencia_confirmada_at into v_cuando;
  return jsonb_build_object('turno', t.id, 'local', t.local_id, 'cuando', v_cuando);
end;
$$;
revoke all on function public.confirmar_asistencia_por_link(text) from public, anon, authenticated, service_role;
grant execute on function public.confirmar_asistencia_por_link(text) to service_role;


-- ════════════════════════════════════════════════════════════════════════════
-- 4) LA COLA DE LOS RECORDATORIOS
-- ════════════════════════════════════════════════════════════════════════════
-- La llave: 32 bytes al azar, en el Vault de la base. Se crea una sola vez.
do $llave$
begin
  if not exists (select 1 from vault.secrets where name = 'recordatorios_llave') then
    perform vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'recordatorios_llave',
      'La llave con la que el reloj de la base le pide a la app que mande los recordatorios por mail (0027).');
  end if;
end $llave$;

create or replace function public.llave_de_recordatorios_valida(p_llave text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce(p_llave, '') <> ''
         and exists (select 1 from vault.decrypted_secrets s
                      where s.name = 'recordatorios_llave' and s.decrypted_secret = p_llave);
$$;
revoke all on function public.llave_de_recordatorios_valida(text) from public, anon, authenticated, service_role;

-- Los turnos que tocan, marcados en el momento (dos pedidos a la vez no toman
-- el mismo: "skip locked"), cada uno con su link nuevo. El link vuelve una sola
-- vez, en esta respuesta: en la base queda su huella.
create or replace function public.tomar_recordatorios(p_llave text, p_tope integer default 100)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  r record;
  v_token text;
  v_lista jsonb := '[]'::jsonb;
begin
  if not public.llave_de_recordatorios_valida(p_llave) then
    raise exception 'La llave de los recordatorios no es válida.' using errcode = '42501';
  end if;

  for r in
    select t.id, t.local_id, l.slug, l.zona_horaria, t.estado, t.fecha, t.hora,
           coalesce(t.cancelacion_horas, 2) as cancelacion_horas,
           t.sena_estado, t.sena_monto, t.metodo_pago,
           coalesce(nullif(btrim(t.cliente_nombre), ''), btrim(concat_ws(' ', p.nombre, p.apellido))) as cliente,
           coalesce(nullif(btrim(t.cliente_email), ''), nullif(btrim(p.email), '')) as email,
           s.nombre as servicio,
           btrim(concat_ws(' ', b.nombre, b.apellido)) as profesional
      from public.turnos t
      join public.locales l on l.id = t.local_id
      join public.servicios s on s.id = t.servicio_id
      join public.barberos b on b.id = t.barbero_id
      left join public.profiles p on p.id = t.cliente_id
     where t.recordatorio_mail_at is null
       and t.estado in ('pendiente', 'confirmado')
       and t.recordatorio_intentos < 3
       -- (el índice: de ayer a pasado mañana alcanza para cualquier zona)
       and t.fecha between current_date - 1 and current_date + 2
       and l.estado = 'activo'
       and (t.fecha + t.hora) > (now() at time zone l.zona_horaria)
       and (t.fecha + t.hora) <= (now() at time zone l.zona_horaria) + interval '24 hours'
       and t.created_at <= ((t.fecha + t.hora) at time zone l.zona_horaria) - interval '24 hours'
       and coalesce(nullif(btrim(t.cliente_email), ''), nullif(btrim(p.email), '')) is not null
     order by t.fecha, t.hora
     limit least(greatest(coalesce(p_tope, 100), 1), 100)
       for update of t skip locked
  loop
    -- 32 bytes al azar en base64 para direcciones web: 43 caracteres, como los
    -- de la reserva (nuevoToken en src/lib/turnos-servidor.ts).
    v_token := translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_');
    update public.turnos
       set recordatorio_mail_at = now(),
           recordatorio_intentos = recordatorio_intentos + 1,
           recordatorio_huella = public.huella_de_link(v_token)
     where id = r.id;
    v_lista := v_lista || jsonb_build_object(
      'id', r.id,
      'local_id', r.local_id,
      'slug', r.slug,
      'token', v_token,
      'email', r.email,
      'cliente', r.cliente,
      'fecha', r.fecha,
      'hora', to_char(r.hora, 'HH24:MI'),
      'hoy', to_char((now() at time zone r.zona_horaria)::date, 'YYYY-MM-DD'),
      'servicio', r.servicio,
      'profesional', r.profesional,
      'cancelacion_horas', r.cancelacion_horas,
      'en_plazo', public.turno_en_plazo(r.fecha, r.hora, r.cancelacion_horas, r.zona_horaria),
      'falta_sena', r.estado = 'pendiente' and r.sena_estado = 'pendiente' and coalesce(r.sena_monto, 0) > 0,
      'sena_monto', r.sena_monto);
  end loop;
  return v_lista;
end;
$$;
revoke all on function public.tomar_recordatorios(text, integer) from public, anon, authenticated, service_role;
grant execute on function public.tomar_recordatorios(text, integer) to service_role;

-- El mail no salió: vuelven a la cola (hasta 3 intentos en total).
create or replace function public.recordatorio_no_salio(p_turnos uuid[])
returns integer language sql security definer set search_path = ''
as $$
  with vueltos as (
    update public.turnos set recordatorio_mail_at = null
     where id = any(coalesce(p_turnos, '{}')) and recordatorio_mail_at is not null
    returning 1
  )
  select count(*)::integer from vueltos;
$$;
revoke all on function public.recordatorio_no_salio(uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.recordatorio_no_salio(uuid[]) to service_role;


-- ════════════════════════════════════════════════════════════════════════════
-- 5) EL RELOJ
-- ════════════════════════════════════════════════════════════════════════════
create extension if not exists pg_net with schema extensions;

-- Prender (con la dirección de la app) o apagar (con null). La corre Nico en el
-- SQL Editor; nadie más la puede llamar.
create or replace function public.prender_recordatorios(p_url text)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  v_url text := nullif(rtrim(btrim(coalesce(p_url, '')), '/'), '');
  v_id uuid;
begin
  select id into v_id from vault.secrets where name = 'recordatorios_url';
  if v_url is null then
    if v_id is not null then
      delete from vault.secrets where id = v_id;
    end if;
    return 'Apagado: la base ya no le pide a la app que mande recordatorios.';
  end if;
  if v_url !~ '^https?://[^/\s]+' then
    raise exception 'Eso no es una dirección: tiene que empezar con https://';
  end if;
  if v_id is null then
    perform vault.create_secret(v_url, 'recordatorios_url',
      'La dirección de la app a la que el reloj le pide los recordatorios (0027).');
  else
    perform vault.update_secret(v_id, v_url);
  end if;
  return 'Prendido: cada 10 minutos la base le pide a ' || v_url || '/api/recordatorios que mande los que tocan.';
end;
$$;
revoke all on function public.prender_recordatorios(text) from public, anon, authenticated, service_role;

-- Cada 10 minutos. Si está apagado (sin dirección), no hace nada. Si ya estaba,
-- cron.schedule con el mismo nombre lo actualiza.
select cron.schedule(
  'recordatorios-por-mail',
  '*/10 * * * *',
  $cron$select net.http_post(
           url := u.decrypted_secret || '/api/recordatorios',
           headers := jsonb_build_object('Content-Type', 'application/json',
                                         'Authorization', 'Bearer ' || k.decrypted_secret),
           body := '{}'::jsonb,
           timeout_milliseconds := 55000)
      from vault.decrypted_secrets u, vault.decrypted_secrets k
     where u.name = 'recordatorios_url' and k.name = 'recordatorios_llave'$cron$
);

-- El reloj anota cada vez que corre, y no borra nunca: cada 10 minutos son 144
-- renglones por día. Todas las noches (4:30 de Argentina) se borra lo de más de
-- 14 días. Las respuestas de la app (net._http_response) se borran solas a las
-- 6 horas.
select cron.schedule(
  'limpiar-registro-del-reloj',
  '30 7 * * *',
  $cron$delete from cron.job_run_details where end_time < now() - interval '14 days'$cron$
);
