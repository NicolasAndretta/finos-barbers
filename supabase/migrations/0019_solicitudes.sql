-- 0019_solicitudes.sql
-- Los pedidos del "Botón de baja" y del "Botón de arrepentimiento" quedan
-- guardados (12/11/2026).
--
-- Hasta acá la página armaba el pedido para mandarlo por mail o por WhatsApp y
-- no guardaba nada: si la persona no lo mandaba, o el mensaje se perdía, nadie
-- se enteraba.
--
-- QUÉ HACE
--   1. La tabla `solicitudes`: cada pedido, con su código, cuándo entró, hasta
--      cuándo hay que responderlo (24 horas) y quién lo respondió.
--      Nadie la lee ni la escribe directo: todo pasa por las tres funciones.
--   2. registrar_solicitud(...): guarda un pedido y devuelve su código
--      (RT-BAJ-261112-K7Q2). La llama solo el servidor de la app, que antes
--      frena a los robots. Acá adentro se revisan otra vez los datos, y no se
--      aceptan más de 3 pedidos por día con el mismo mail.
--   3. solicitudes_del_equipo(): la lista, para el panel de la plataforma.
--      Para quien no es del equipo, vacía.
--   4. marcar_solicitud_respondida(...): el equipo anota que la respondió.
--
--   5. Tres nombres que un local ya no puede usar: "solicitudes", "diag-ip" y
--      "nuevo". Son páginas del panel de la plataforma (/plataforma/solicitudes
--      ...), y la ficha de un local con ese nombre quedaría tapada por ellas.
--      Si algún local ya se llamara así, la migración frena y lo dice.
--
-- El plazo de 24 horas es el compromiso que la página le hace a quien pide. Si
-- además es exactamente lo que exige la norma, lo confirma el abogado:
-- docs/PASE-RETOQUE.md, sección 3.
--
-- No borra datos. Es idempotente. No toca nada de la web de 369.


-- ════════════════════════════════════════════════════════════════════════════
-- 1) LA TABLA
-- ════════════════════════════════════════════════════════════════════════════
create table if not exists public.solicitudes (
  id             uuid primary key default gen_random_uuid(),
  tipo           text not null,
  codigo         text not null,
  nombre         text not null,
  mail           text not null,
  -- El nombre del local, como lo escribió la persona: puede no coincidir con
  -- ninguno (por eso no es un vínculo a `locales`).
  local_texto    text not null,
  detalle        text,
  creada_at      timestamptz not null default now(),
  vence_at       timestamptz not null default (now() + interval '24 hours'),
  respondida_at  timestamptz,
  respondida_por uuid references public.profiles (id) on delete set null,
  nota           text,
  constraint solicitudes_tipo_check check (tipo in ('baja', 'arrepentimiento')),
  constraint solicitudes_codigo_key unique (codigo)
);

comment on table public.solicitudes is
  'Pedidos del Botón de baja y del Botón de arrepentimiento del producto. Solo por funciones: registrar_solicitud (el servidor) y las dos del equipo.';

create index if not exists solicitudes_mail_idx on public.solicitudes (lower(mail), creada_at);
create index if not exists solicitudes_sin_responder_idx on public.solicitudes (vence_at) where respondida_at is null;

alter table public.solicitudes enable row level security;
-- Sin políticas a propósito: ni un visitante ni una cuenta la ven. El servidor
-- (service_role) queda con acceso para las copias y los scripts.
revoke all on table public.solicitudes from public, anon, authenticated, service_role;
grant all on table public.solicitudes to service_role;


-- ════════════════════════════════════════════════════════════════════════════
-- 2) GUARDAR UN PEDIDO
-- ════════════════════════════════════════════════════════════════════════════
create or replace function public.registrar_solicitud(
  p_tipo text, p_nombre text, p_mail text, p_local text, p_detalle text
)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  v_nombre  text := btrim(coalesce(p_nombre, ''));
  v_mail    text := lower(btrim(coalesce(p_mail, '')));
  v_local   text := btrim(coalesce(p_local, ''));
  v_detalle text := nullif(btrim(coalesce(p_detalle, '')), '');
  -- Sin las letras y los números que se confunden (0 y O, 1 e I).
  v_letras  constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_azar    bytea;
  v_codigo  text;
  v_intento integer;
begin
  if p_tipo is null or p_tipo not in ('baja', 'arrepentimiento') then
    raise exception 'El pedido tiene que ser de baja o de arrepentimiento.';
  end if;
  if char_length(v_nombre) < 2 or char_length(v_nombre) > 120 then
    raise exception 'Poné tu nombre y apellido.';
  end if;
  if char_length(v_mail) > 200 or v_mail !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'Revisá el mail: no parece una dirección válida.';
  end if;
  if char_length(v_local) < 1 or char_length(v_local) > 120 then
    raise exception 'Poné el nombre de tu local.';
  end if;
  if char_length(coalesce(v_detalle, '')) > 1000 then
    raise exception 'El detalle es demasiado largo (hasta 1000 letras).';
  end if;

  -- Para que nadie llene la lista: 3 pedidos por día con el mismo mail.
  if (select count(*) from public.solicitudes s
       where lower(s.mail) = v_mail and s.creada_at > now() - interval '24 hours') >= 3 then
    raise exception 'Ya recibimos tus pedidos de hoy con ese mail. Si necesitás algo más, escribinos.';
  end if;

  -- RT-BAJ-261112-K7Q2: el tipo, la fecha (en Buenos Aires) y 4 caracteres al
  -- azar. Si justo el código ya existe, se arma otro.
  for v_intento in 1..6 loop
    v_azar := uuid_send(gen_random_uuid());
    v_codigo := 'RT-' || case p_tipo when 'baja' then 'BAJ' else 'ARR' end
             || '-' || to_char(now() at time zone 'America/Argentina/Buenos_Aires', 'YYMMDD') || '-'
             || substr(v_letras, (get_byte(v_azar, 0) % 32) + 1, 1)
             || substr(v_letras, (get_byte(v_azar, 1) % 32) + 1, 1)
             || substr(v_letras, (get_byte(v_azar, 2) % 32) + 1, 1)
             || substr(v_letras, (get_byte(v_azar, 3) % 32) + 1, 1);
    begin
      insert into public.solicitudes (tipo, codigo, nombre, mail, local_texto, detalle)
      values (p_tipo, v_codigo, v_nombre, v_mail, v_local, v_detalle);
      return v_codigo;
    exception when unique_violation then
      -- otro pedido tiene ese código: se prueba con uno nuevo
      null;
    end;
  end loop;
  raise exception 'No pudimos registrar el pedido. Probá de nuevo en un momento.';
end;
$$;

-- Solo el servidor de la app.
revoke all on function public.registrar_solicitud(text, text, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.registrar_solicitud(text, text, text, text, text) to service_role;


-- ════════════════════════════════════════════════════════════════════════════
-- 3) LA LISTA, PARA EL EQUIPO
-- ════════════════════════════════════════════════════════════════════════════
-- Primero las que faltan responder (la que vence antes, arriba); después las
-- ya respondidas, de la más nueva a la más vieja. Hasta 300.
create or replace function public.solicitudes_del_equipo()
returns table (
  id uuid, tipo text, codigo text, nombre text, mail text, local_texto text, detalle text,
  creada_at timestamptz, vence_at timestamptz,
  respondida_at timestamptz, respondida_por text, nota text
)
language sql stable security definer set search_path = ''
as $$
  select s.id, s.tipo, s.codigo, s.nombre, s.mail, s.local_texto, s.detalle,
         s.creada_at, s.vence_at,
         s.respondida_at, nullif(btrim(concat_ws(' ', p.nombre, p.apellido)), ''), s.nota
    from public.solicitudes s
    left join public.profiles p on p.id = s.respondida_por
   where public.es_equipo()
   order by (s.respondida_at is not null), s.vence_at, s.respondida_at desc
   limit 300;
$$;

revoke all on function public.solicitudes_del_equipo() from public, anon, authenticated, service_role;
grant execute on function public.solicitudes_del_equipo() to authenticated, service_role;


-- ════════════════════════════════════════════════════════════════════════════
-- 4) ANOTAR QUE SE RESPONDIÓ
-- ════════════════════════════════════════════════════════════════════════════
create or replace function public.marcar_solicitud_respondida(p_solicitud uuid, p_nota text)
returns timestamptz language plpgsql security definer set search_path = ''
as $$
declare
  v_nota text := nullif(btrim(coalesce(p_nota, '')), '');
  v_cuando timestamptz;
begin
  if not public.es_equipo() then
    raise exception 'Solo el equipo de la plataforma responde los pedidos.' using errcode = '42501';
  end if;
  if char_length(coalesce(v_nota, '')) > 500 then
    raise exception 'La nota es demasiado larga (hasta 500 letras).';
  end if;
  update public.solicitudes
     set respondida_at = now(), respondida_por = auth.uid(), nota = v_nota
   where id = p_solicitud and respondida_at is null
  returning respondida_at into v_cuando;
  if v_cuando is null then
    raise exception 'Ese pedido no existe o ya estaba respondido.';
  end if;
  return v_cuando;
end;
$$;

revoke all on function public.marcar_solicitud_respondida(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.marcar_solicitud_respondida(uuid, text) to authenticated, service_role;


-- ════════════════════════════════════════════════════════════════════════════
-- 5) LOS NOMBRES DE LAS PÁGINAS NUEVAS DE LA PLATAFORMA
-- ════════════════════════════════════════════════════════════════════════════
do $nombres$
declare
  v_slug text;
begin
  select slug into v_slug
    from public.locales
   -- los tres nuevos, y los cuatro de la 0018 por si esa todavía no se corrió
   where slug in ('solicitudes', 'diag-ip', 'nuevo', 'terminos', 'privacidad', 'arrepentimiento', 'baja')
   limit 1;
  if v_slug is not null then
    raise exception 'El local "%" usa un nombre que ahora es de una página de la plataforma: renombralo antes de correr esta migración.', v_slug;
  end if;
end $nombres$;

-- La misma lista de la 0018, más los tres nombres.
alter table public.locales drop constraint if exists locales_slug_no_reservado;
alter table public.locales add constraint locales_slug_no_reservado
  check (slug <> all (array[
    -- de la plataforma
    'login', 'register', 'registro', 'recuperar', 'restablecer', 'auth', 'api',
    'plataforma', 'producto', 'precios', 'ayuda', 'soporte', 'app', 'www',
    'icon', 'apple-icon', 'manifest', 'robots', 'sitemap', 'favicon',
    -- de la página del producto (0018)
    'terminos', 'privacidad', 'arrepentimiento', 'baja',
    -- páginas del panel de la plataforma (0019)
    'solicitudes', 'diag-ip', 'nuevo',
    -- de la demo vieja (redirigen a /roble/...)
    'admin', 'barbero', 'dashboard', 'reservar', 'turnos', 'tienda', 'checkout'
  ]));
