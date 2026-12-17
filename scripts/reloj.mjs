/**
 * scripts/reloj.mjs
 *
 * El reloj de la base (pg_cron, desde la migración 0015): qué tareas tiene
 * programadas, cómo salió la última vez de cada una, si el recordatorio por
 * mail (0027) está prendido y qué contestó la app, cómo salió el mail diario
 * de cobros (0030) los últimos días, y qué muestras vencen
 * pronto. Solo lee: se puede correr en producción sin --produccion.
 *
 * ─── Uso ─────────────────────────────────────────────────────────────────────
 *   node scripts/reloj.mjs
 *   node scripts/reloj.mjs --env .env.produccion.local
 */
import { describirDestino, leerArgumentos, leerEnv } from './lib/entorno.mjs'
import { abrirSoloLectura, conectar } from './lib/postgres.mjs'

const { opciones } = leerArgumentos(['env'])
const env = leerEnv(opciones.env || '.env.local')

console.log(`El reloj de la base (${describirDestino(env)})\n`)
const cliente = await conectar(env)
try {
  await abrirSoloLectura(cliente)
  const [{ hay }] = (await cliente.query(`select to_regclass('cron.job') is not null as hay`)).rows
  if (!hay) {
    console.log('  ✗ Esta base no tiene el reloj (falta la migración 0015).')
    process.exitCode = 1
  } else {
    const { rows: tareas } = await cliente.query(`select jobid, jobname, schedule, active from cron.job order by jobname`)
    if (!tareas.length) console.log('  (no hay tareas programadas)')
    for (const t of tareas) console.log(`  ${t.active ? '✓' : '⏸'} ${t.jobname}  (${t.schedule}, en UTC)`)

    // La última vez de cada tarea (los recordatorios corren cada 10 minutos: si
    // se listaran todas juntas, taparían a las de una vez por noche).
    const { rows: corridas } = await cliente.query(`
      select distinct on (j.jobname) j.jobname, d.status, d.return_message,
             to_char(d.start_time at time zone 'America/Argentina/Buenos_Aires', 'DD/MM HH24:MI') as cuando,
             (select count(*) from cron.job_run_details x
               where x.jobid = j.jobid and x.status <> 'succeeded' and x.start_time > now() - interval '1 day') as fallas
        from cron.job_run_details d join cron.job j on j.jobid = d.jobid
       order by j.jobname, d.start_time desc`)
    console.log('\n  La última vez que corrió cada una:')
    if (!corridas.length) console.log('    (todavía no corrió ninguna)')
    for (const c of corridas) {
      const fallas = Number(c.fallas) ? `  (${c.fallas} con error en las últimas 24 horas)` : ''
      console.log(`    ${c.status === 'succeeded' ? '✓' : '✗'} ${c.cuando}  ${c.jobname}  ${c.return_message ?? ''}${fallas}`)
    }

    // El recordatorio por mail (0027): prendido o apagado, y qué contestó la app.
    const [{ hayRecordatorios }] = (await cliente.query(
      `select to_regprocedure('public.prender_recordatorios(text)') is not null as "hayRecordatorios"`)).rows
    if (hayRecordatorios) {
      const { rows: [dir] } = await cliente.query(`select decrypted_secret as url from vault.decrypted_secrets where name = 'recordatorios_url'`)
      console.log(`\n  El recordatorio por mail: ${dir ? `PRENDIDO → ${dir.url}/api/recordatorios` : 'APAGADO (se prende con prender_recordatorios, ver docs/PASE-PLANES-EN-PESOS.md)'}`)
      if (dir) {
        const { rows: respuestas } = await cliente.query(`
          select status_code, left(coalesce(content, error_msg, ''), 120) as que,
                 to_char(created at time zone 'America/Argentina/Buenos_Aires', 'DD/MM HH24:MI') as cuando
            from net._http_response order by created desc limit 3`)
        if (!respuestas.length) console.log('    (la app todavía no contestó ninguna vez: la base le pide cada 10 minutos)')
        for (const r of respuestas) console.log(`    ${r.status_code === 200 ? '✓' : '✗'} ${r.cuando}  ${r.status_code ?? 'sin respuesta'}  ${r.que}`)
      }
    }

    // El mail diario de cobros (0030): sale con el mismo pedido del reloj, desde las 9.
    const [{ hayMailDeCobros }] = (await cliente.query(
      `select to_regclass('public.mails_de_cobros') is not null as "hayMailDeCobros"`)).rows
    if (hayMailDeCobros) {
      const { rows: dias } = await cliente.query(`
        select to_char(fecha, 'DD/MM') as dia, intentos, locales, left(coalesce(detalle, ''), 80) as detalle,
               to_char(salio_at at time zone 'America/Argentina/Buenos_Aires', 'HH24:MI') as salio,
               en_curso_desde is not null as en_curso
          from public.mails_de_cobros order by fecha desc limit 5`)
      console.log('\n  El mail diario de cobros (los últimos días):')
      if (!dias.length) console.log('    (todavía no corrió ningún día: sale con la primera vuelta del reloj después de las 9)')
      for (const d of dias) {
        const que = d.salio
          ? (d.locales ? `salió a las ${d.salio} con ${d.locales} local(es)` : `no había nada que avisar (${d.salio})`)
          : d.en_curso ? 'mandándose ahora' : `no salió (${d.intentos} de 3 intentos): ${d.detalle}`
        console.log(`    ${d.salio ? '✓' : '✗'} ${d.dia}  ${que}`)
      }
    }

    const { rows: vencen } = await cliente.query(`
      select slug, to_char(muestra_hasta at time zone 'America/Argentina/Buenos_Aires', 'DD/MM') as hasta
        from public.locales
       where estado = 'demo' and muestra_hasta is not null
       order by muestra_hasta limit 10`)
    console.log('\n  Las muestras que vencen (se archivan solas esa noche):')
    if (!vencen.length) console.log('    (ninguna: las que hay no vencen, como Roble)')
    for (const v of vencen) console.log(`    /${v.slug}  →  ${v.hasta}`)
  }
} finally {
  await cliente.end()
}
