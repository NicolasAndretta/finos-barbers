-- supabase/demos/malva.sql — Malva, la demo de estética (uñas, pestañas y piel). 14/12/2026.
--
-- La segunda demo del producto, al lado de Roble (barbería): la página del producto la muestra
-- para uñas, pestañas y cejas, y estética. Como Roble, es una muestra que no vence
-- (muestra_hasta vacío) y que la plataforma no deja activar ni archivar (PRODUCTO.demos).
--
-- Cómo se corre:
--   desarrollo:  node scripts/migrate.mjs supabase/demos/malva.sql
--   producción:  SOLO con el OK de Nico, y después de publicar el código de la rama
--                retoque/alta-sola (antes, la página del producto no la muestra):
--                node scripts/migrate.mjs --env .env.produccion.local --produccion supabase/demos/malva.sql
--
-- Se puede correr más de una vez: si "malva" ya existe, no toca nada.
-- Los datos son inventados (es una muestra), como los de Roble. El WhatsApp es el del producto.
-- No tiene reseñas: en Retoque solo deja una quien tuvo un turno, y acá no se inventan.
-- No toca nada de la web de 369.

do $malva$
declare
  v_id uuid;
begin
  if exists (select 1 from public.locales where slug = 'malva') then
    raise notice 'Malva ya existe: no se toca nada.';
    return;
  end if;

  insert into public.locales (
    slug, nombre, nombre_corto, lema, descripcion, estado, rubro, plan, acento,
    whatsapp, whatsapp_mensaje, direccion, ciudad, mapa_query,
    sena_porcentaje, medios_pago, muestra_hasta
  )
  values (
    'malva', 'Malva Estética', 'Malva', 'Uñas, pestañas y piel, con turno.',
    'Estudio de estética en Buenos Aires: uñas, pestañas, cejas y tratamientos faciales. Elegí el servicio, con quién y el horario, y reservá online.',
    'demo', 'estetica', 'premium', 'violeta',
    '5491157641147', '¡Hola Malva! Quería hacer una consulta / reservar un turno.',
    'Av. Malva 850', 'CABA, Buenos Aires', 'Caballito, CABA, Buenos Aires',
    30, array['Transferencia', 'Mercado Pago', 'Efectivo'], null
  )
  returning id into v_id;

  -- Servicios de los tres rubros de belleza (precios de referencia, en pesos).
  insert into public.servicios (local_id, nombre, descripcion, precio, duracion_minutos)
  values
    (v_id, 'Esmaltado semipermanente', 'Manos, con preparación de uñas', 15000, 60),
    (v_id, 'Kapping', 'Refuerzo sobre la uña natural, con esmaltado', 20000, 75),
    (v_id, 'Lifting de pestañas', 'Con tinte incluido', 20000, 60),
    (v_id, 'Extensiones pelo a pelo', 'Colocación completa', 35000, 120),
    (v_id, 'Perfilado de cejas', 'Diseño y depilación', 9000, 30),
    (v_id, 'Limpieza facial profunda', 'Con extracción e hidratación', 25000, 60);

  insert into public.barberos (local_id, nombre, apellido, especialidad, bio)
  values
    (v_id, 'Ana', '', 'Uñas · Semipermanente y kapping', 'Manos prolijas y que duran. Semipermanente, kapping y diseños simples.'),
    (v_id, 'Cami', '', 'Pestañas y cejas', 'Lifting, extensiones pelo a pelo y perfilado de cejas.'),
    (v_id, 'Sofía', '', 'Cosmetóloga · Faciales', 'Limpiezas profundas y tratamientos de piel, con un diagnóstico antes de empezar.');

  -- El horario del local: de lunes (1) a sábado (6), de 10 a 20, como Roble.
  insert into public.horarios (local_id, barbero_id, dia_semana, desde, hasta)
  select v_id, null, d, '10:00', '20:00' from generate_series(1, 6) as d;

  raise notice 'Malva creada: /malva';
end $malva$;
