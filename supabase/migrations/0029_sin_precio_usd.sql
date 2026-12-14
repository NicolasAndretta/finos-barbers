-- 0029_sin_precio_usd.sql — Se borra planes.precio_usd (14/12/2026).
--
-- La 0026 pasó los precios a pesos (planes.precio_ars) y dejó precio_usd para el código de
-- antes. El código publicado desde el 13/12 ya no la lee (`grep -rn precio_usd src` no da nada),
-- así que se borra (el punto 13 del pase después del dominio).
--
-- Es lo único que hace. Lo que se pierde: los tres precios viejos en dólares (19, 35 y 59), que
-- ya no se usan en ningún lado. Es idempotente. No toca nada de la web de 369.
--
-- Cuándo se corre: cuando quieras, antes o después de publicar. Ni el código de main ni el de
-- esta rama la leen.
--
-- En desarrollo se pasa sola, con migrate.mjs (como las anteriores). preparar-desarrollo sobre una
-- base que ya existe se frena antes, en la 0000 ("column role does not exist": pasa desde la 0015,
-- que borró profiles.role); sobre una base nueva, esta va última y no molesta a ninguna.

alter table public.planes drop column if exists precio_usd;
