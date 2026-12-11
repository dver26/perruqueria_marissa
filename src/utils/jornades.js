import { LIMITS_TORNS, TAULES, TORNS } from './consts.js'
import { supabase } from './supabase.js'

export const formatDataLocal = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short' })
export const minutsDia = 24 * 60
const estatsDeCancelacio = new Set(['cancelada', 'cancelado', 'anulada', 'anulado'])

export function sumarDies(data, dies) {
  return new Date(data.getFullYear(), data.getMonth(), data.getDate() + dies)
}

function aMinuts(hora) {
  const [hores, minuts] = hora.split(':').map(Number)
  return hores * 60 + minuts
}

export function formatHora(minuts) {
  const hores = String(Math.floor(minuts / 60)).padStart(2, '0')
  return `${hores}:${String(minuts % 60).padStart(2, '0')}`
}

export function formatFranja({ inici, fi }) {
  return `${formatHora(inici)}–${formatHora(fi)}`
}

export function retallarFranja(franja, inici, fi) {
  return { ...franja, inici: Math.max(inici, franja.inici), fi: Math.min(fi, franja.fi) }
}

export function teDurada({ inici, fi }) {
  return fi > inici
}

export function franjaDelDia({ fecha_inicio, fecha_fin }, dia) {
  return {
    inici: fecha_inicio.slice(0, 10) < dia ? 0 : aMinuts(fecha_inicio.slice(11)),
    fi: !fecha_fin || fecha_fin.slice(0, 10) > dia ? minutsDia : aMinuts(fecha_fin.slice(11))
  }
}

function frangesDelDia(franges, data) {
  const dia = formatDataLocal.format(data)
  const seguent = formatDataLocal.format(sumarDies(data, 1))
  return franges.filter(({ fecha_inicio, fecha_fin }) =>
    fecha_inicio.replace(' ', 'T') < `${seguent}T00:00:00` &&
    (!fecha_fin || fecha_fin.replace(' ', 'T') > `${dia}T00:00:00`)
  ).map((franja) => ({ ...franja, ...franjaDelDia(franja, dia) })).filter(teDurada)
}

function citaCancelada(tasca) {
  return [tasca.estado, tasca.cita_servicios?.citas?.estado].some((estat) =>
    estatsDeCancelacio.has(estat?.trim().toLowerCase())
  )
}

function tornsDeLaTreballadora(horaris, tornSeleccionat) {
  const { inici: iniciTorn, fi: fiTorn } = LIMITS_TORNS[tornSeleccionat]
  return horaris.flatMap((horari) => {
    const mati = [horari.hora_inicio_manana, horari.hora_fin_manana]
    const tarda = [horari.hora_inicio_tarde, horari.hora_fin_tarde]
    if (tornSeleccionat === TORNS.MATI) return [mati]
    if (tornSeleccionat === TORNS.TARDA) return [tarda]
    return [mati, tarda]
  })
    .filter(([inici, fi]) => inici && fi)
    .map(([inici, fi]) => ({ inici: aMinuts(inici), fi: aMinuts(fi) }))
    .map((franja) => retallarFranja(franja, iniciTorn, fiTorn))
    .filter(teDurada)
    .sort((a, b) => a.inici - b.inici)
}

export async function carregarJornades(data, nombreDies, tornSeleccionat, signal, { perData = false, detallDiari = false, incloureClients = false, citaOmesa = null, totesTreballadores = false } = {}) {
  const primerDia = formatDataLocal.format(data)
  const limit = formatDataLocal.format(sumarDies(data, nombreDies))
  const dates = Array.from({ length: nombreDies }, (_, index) => sumarDies(data, index))
  const diesSetmana = dates.flatMap((dia) => dia.getDay() === 0 ? [0, 7] : [dia.getDay()])
  const consultaEmpleats = supabase.from(TAULES.EMPLEADOS).select('id,nombre').is('fecha_baja', null)
  const filtreEmpleats = perData
    ? consultaEmpleats.or('activo.eq.true,inactivo_por_ausencia.eq.true')
    : consultaEmpleats.eq('activo', true)
  const campsCita = ['estado']
  if (detallDiari) campsCita.push('observaciones')
  if (detallDiari || incloureClients) campsCita.push('clientes(nombre,apellidos)')

  const [empleats, horaris, absencies, cites] = await Promise.all([
    filtreEmpleats.order('nombre').abortSignal(signal),
    supabase.from(TAULES.HORARIOS_EMPLEADOS)
      .select('empleado_id,dia_semana,hora_inicio_manana,hora_fin_manana,hora_inicio_tarde,hora_fin_tarde')
      .in('dia_semana', diesSetmana).abortSignal(signal),
    supabase.from(TAULES.AUSENCIAS_EMPLEADOS)
      .select(`empleado_id,fecha_inicio,fecha_fin,tipo${detallDiari ? ',motivo' : ''}`)
      .lt('fecha_inicio', `${limit}T00:00:00`).or(`fecha_fin.is.null,fecha_fin.gt.${primerDia}T00:00:00`)
      .abortSignal(signal),
    supabase.from(TAULES.CITA_TAREAS_EMPLEADOS)
      .select(`empleado_id,cita_tareas!inner(cita_id,fecha_inicio,fecha_fin,estado,tareas(nombre),cita_servicios(servicios(nombre),citas(${campsCita.join(',')})))`)
      .lt('cita_tareas.fecha_inicio', `${limit}T00:00:00`)
      .gt('cita_tareas.fecha_fin', `${primerDia}T00:00:00`)
      .abortSignal(signal)
  ])

  const error = [empleats, horaris, absencies, cites].find((resposta) => resposta.error)?.error
  if (error) throw error

  const treballadores = empleats.data.map(({ id, nombre }) => ({ id, nom: nombre }))
  const assignacions = cites.data.filter(({ cita_tareas }) => cita_tareas.cita_id !== citaOmesa && !citaCancelada(cita_tareas))
  const limits = LIMITS_TORNS[tornSeleccionat]

  const dies = dates.map((dataDia) => ({
    data: dataDia,
    jornada: treballadores.map(({ id, nom }) => {
      const horarisDelDia = horaris.data.filter((horari) =>
        horari.empleado_id === id && horari.dia_semana % 7 === dataDia.getDay()
      )
      const torns = tornsDeLaTreballadora(horarisDelDia, tornSeleccionat)
      const absenciesDia = frangesDelDia(absencies.data.filter((absencia) => absencia.empleado_id === id), dataDia)
      const feines = assignacions.filter((assignacio) => assignacio.empleado_id === id).map(({ cita_tareas }) => cita_tareas)
      const horesOcupades = frangesDelDia(feines, dataDia).map((franja) => {
        const cita = franja.cita_servicios?.citas
        return {
          inici: franja.inici,
          fi: franja.fi,
          citaId: franja.cita_id,
          tasca: franja.tareas?.nombre,
          servei: franja.cita_servicios?.servicios?.nombre,
          nomClient: [cita?.clientes?.nombre, cita?.clientes?.apellidos].filter(Boolean).join(' ').trim(),
          observacions: cita?.observaciones?.trim()
        }
      }).sort((a, b) => a.inici - b.inici)
      const ocupades = horesOcupades.map((franja) => retallarFranja(franja, limits.inici, limits.fi)).filter(teDurada)

      return { id, nom, torns, absencies: absenciesDia, ocupades }
    }).filter(({ torns, absencies, ocupades }) =>
      !perData || totesTreballadores || ocupades.length > 0 || absencies.length > 0 ||
      frangesLliures({ torns, absencies, ocupades: [] }).length > 0
    )
  }))

  return { treballadores, dies }
}

export function frangesLliures({ torns, absencies, ocupades }) {
  const tornsUnits = []
  for (const torn of torns) {
    const ultim = tornsUnits.at(-1)
    if (ultim && torn.inici <= ultim.fi) ultim.fi = Math.max(ultim.fi, torn.fi)
    else tornsUnits.push({ ...torn })
  }

  const bloquejos = [...absencies, ...ocupades].sort((a, b) => a.inici - b.inici)
  return tornsUnits.flatMap((torn) => {
    const lliures = []
    let iniciLliure = torn.inici
    for (const bloqueig of bloquejos) {
      if (bloqueig.fi <= iniciLliure) continue
      if (bloqueig.inici >= torn.fi) break
      if (bloqueig.inici > iniciLliure) lliures.push({ inici: iniciLliure, fi: bloqueig.inici })
      iniciLliure = Math.max(iniciLliure, bloqueig.fi)
    }
    if (iniciLliure < torn.fi) lliures.push({ inici: iniciLliure, fi: torn.fi })
    return lliures
  })
}

export function percentatgeOcupat(jornada) {
  const durada = (franges) => franges.reduce((total, { inici, fi }) => total + fi - inici, 0)
  let minutsDisponibles = 0
  let minutsLliures = 0

  for (const horari of jornada) {
    minutsDisponibles += durada(frangesLliures({ ...horari, ocupades: [] }))
    minutsLliures += durada(frangesLliures(horari))
  }

  return minutsDisponibles ? Math.round(100 * (minutsDisponibles - minutsLliures) / minutsDisponibles) : null
}
