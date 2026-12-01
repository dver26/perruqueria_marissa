import { TAULES } from './consts.js'
import { supabase } from './supabase.js'

export async function carregarCatalegReserva(serveis, signal, { ambDuracions = true } = {}) {
  const tasques = await supabase.from(TAULES.TAREAS).select('id,nombre,servicio_id')
    .in('servicio_id', serveis).order('orden').order('id').abortSignal(signal)
  if (tasques.error) throw tasques.error
  if (!tasques.data.length) return []

  const ids = tasques.data.map(({ id }) => id)
  const [assignacions, duracions] = await Promise.all([
    supabase.from(TAULES.EMPLEADO_TAREAS).select('tarea_id,empleado_id')
      .in('tarea_id', ids).abortSignal(signal),
    ambDuracions ? supabase.from(TAULES.DURACIONS).select('tarea_id,duracio_minuts')
      .in('tarea_id', ids).order('duracio_minuts').abortSignal(signal) : { data: [] }
  ])
  if (assignacions.error || duracions.error) throw assignacions.error ?? duracions.error

  return serveis.flatMap((id) => tasques.data.filter((tasca) => tasca.servicio_id === id)).map(({ id, nombre }) => ({
    id,
    nom: nombre,
    habituals: duracions.data.filter(({ tarea_id }) => tarea_id === id).map(({ duracio_minuts }) => duracio_minuts),
    requereixTreballadora: !/^exposici[oó]n?(?:\s|$)/i.test(nombre),
    candidates: assignacions.data.filter(({ tarea_id }) => tarea_id === id).map(({ empleado_id }) => empleado_id)
  }))
}
