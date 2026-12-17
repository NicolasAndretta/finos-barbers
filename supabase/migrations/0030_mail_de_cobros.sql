-- 0030_mail_de_cobros.sql — El mail diario de cobros, para el equipo (16/12/2026).
--
-- Hasta acá el aviso del día 25 y la pausa del día 35 dependían de que Nico entrara a
-- /plataforma: si un día no entraba, no pasaba nada solo. Desde acá, todas las mañanas le llega
-- un mail corto (a AVISOS_MAIL) con los locales a los que hay que avisarles, los que vencen hoy,
-- los vencidos y los que hay que pausar, cada uno con el link a su ficha. Si no hay nada, no se
-- manda.
--
-- No hay reloj nuevo: lo dispara el mismo que los recordatorios (0027). Cada 10 minutos la base
-- le pide a /api/recordatorios que mande lo que toca, con la llave de su Vault; la app, además
-- de los recordatorios, se fija si ya es la hora del mail de cobros y si hoy todavía no salió.
--
-- QUÉ HACE
--   1. mails_de_cobros: un renglón por día (la fecha de Argentina). Que el renglón exista y
--      tenga salio_at quiere decir que ese día ya se resolvió: salió el mail, o no había nada
--      que avisar. La clave es la fecha: dos pedidos a la vez no pueden tomar el mismo día.
--   2. tomar_mail_de_cobros(llave): revisa la llave (la misma de los recordatorios), toma el día
--      si nadie lo tomó (o si el intento anterior quedó colgado más de 10 minutos, hasta 3
--      intentos) y devuelve los locales activos con lo que hace falta para calcular su etapa de
--      cobro. Si el día ya estaba tomado o resuelto, devuelve null. Las etapas NO se calculan
--      acá: las calcula la app con la misma cuenta que usa /plataforma (src/lib/cobro.ts).
--   3. cerrar_mail_de_cobros(fecha, salio, locales, detalle): salió (o no hacía falta) → el día
--      queda resuelto; no salió → se suelta para que la vuelta siguiente lo intente otra vez.
--
-- Cuándo se corre: ANTES de publicar el código de la rama retoque/mail-diario (el código nuevo
-- llama a estas funciones; si no están, los recordatorios salen igual y el mail de cobros
-- queda anotado como error en el registro del servidor). El código de antes no las usa:
-- correrla antes no rompe nada.
--
-- No borra ni cambia datos (una tabla nueva, vacía, y dos funciones). Es idempotente. No toca
-- nada de la web de 369.


-- ════════════════════════════════════════════════════════════════════════════
-- 1) UN RENGLÓN POR DÍA
-- ════════════════════════════════════════════════════════════════════════════
create table if not exists public.mails_de_cobros (
  fecha           date primary key,
  -- Cuántas veces se tomó el día (se corta a las 3).
  intentos        smallint not null default 1,
  -- Desde cuándo lo tiene tomado un pedido (vacío: nadie). A los 10 minutos se da por colgado.
  en_curso_desde  timestamptz,
  -- Cuándo se resolvió: salió el mail, o no había nada que avisar. Vacío: todavía no.
  salio_at        timestamptz,
  -- Cuántos locales iban en el mail (0: no había nada y no se mandó).
  locales         integer,
  -- El id de Resend, o por qué no salió la última vez.
  detalle         text
);

comment on table public.mails_de_cobros is
  'El mail diario de cobros para el equipo (0030): un renglón por día (fecha de Argentina). Lo escribe solo el servidor.';

alter table public.mails_de_cobros enable row level security;
-- Sin políticas: nadie la lee ni la escribe desde el navegador. Solo las funciones de abajo.
revoke all on table public.mails_de_cobros from public, anon, authenticated;


-- ════════════════════════════════════════════════════════════════════════════
-- 2) TOMAR EL DÍA
-- ════════════════════════════════════════════════════════════════════════════
create or replace function public.tomar_mail_de_cobros(p_llave text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  v_tomado date;
  v_locales jsonb;
begin
  if not public.llave_de_recordatorios_valida(p_llave) then
    raise exception 'La llave de los recordatorios no es válida.' using errcode = '42501';
  end if;

  -- El primero que llega lo toma. Si ya estaba: solo si no se resolvió, no está en curso (o se
  -- colgó hace más de 10 minutos) y no se intentó 3 veces.
  insert into public.mails_de_cobros as m (fecha, intentos, en_curso_desde)
  values (v_hoy, 1, now())
  on conflict (fecha) do update
     set intentos = m.intentos + 1, en_curso_desde = now()
   where m.salio_at is null
     and m.intentos < 3
     and (m.en_curso_desde is null or m.en_curso_desde < now() - interval '10 minutes')
  returning m.fecha into v_tomado;

  if v_tomado is null then
    return null;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', l.id,
           'slug', l.slug,
           'nombre', l.nombre,
           'estado', l.estado,
           'plan', coalesce(p.nombre, l.plan),
           'gratis_hasta', l.gratis_hasta,
           'pagado_hasta', l.pagado_hasta,
           'pausa_motivo', l.pausa_motivo,
           'whatsapp', nullif(btrim(coalesce(l.whatsapp, '')), '')) order by l.nombre), '[]'::jsonb)
    into v_locales
    from public.locales l
    left join public.planes p on p.codigo = l.plan
   where l.estado = 'activo';

  return jsonb_build_object('fecha', v_hoy, 'locales', v_locales);
end;
$$;
revoke all on function public.tomar_mail_de_cobros(text) from public, anon, authenticated, service_role;
grant execute on function public.tomar_mail_de_cobros(text) to service_role;


-- ════════════════════════════════════════════════════════════════════════════
-- 3) CERRAR EL DÍA (O SOLTARLO)
-- ════════════════════════════════════════════════════════════════════════════
-- p_salio: salió el mail, o no había nada que mandar → el día queda resuelto.
-- Si no: se suelta, y la vuelta siguiente del reloj (10 minutos) lo intenta de nuevo.
create or replace function public.cerrar_mail_de_cobros(p_fecha date, p_salio boolean, p_locales integer, p_detalle text)
returns void language sql security definer set search_path = ''
as $$
  update public.mails_de_cobros
     set en_curso_desde = null,
         salio_at = case when p_salio then now() end,
         locales = p_locales,
         detalle = left(p_detalle, 500)
   where fecha = p_fecha and salio_at is null;
$$;
revoke all on function public.cerrar_mail_de_cobros(date, boolean, integer, text) from public, anon, authenticated, service_role;
grant execute on function public.cerrar_mail_de_cobros(date, boolean, integer, text) to service_role;
