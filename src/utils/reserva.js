import { ACTIONS, LIMITS_TORNS, PANTALLAS, RESERVA_BUIDA, TORNS } from './consts.js'
import { carregarJornades, frangesLliures, sumarDies } from './jornades.js'

const diesPerConsulta = 7
const minutsFranja = 15
const minutsMaximsEspera = 30
export const diesMaximCerca = 90

export function cancelarReserva(state, dispatch) {
  if (state.guardantReserva) return
  dispatch({
    type: ACTIONS.ACTUALITZAR,
    payload: {
      ...RESERVA_BUIDA,
      client: null,
      pantalla: state.citaOriginal ? PANTALLAS.RESUM_DIA : PANTALLAS.INICIO
    }
  })
}

export function prepararPas(tasques, assignacions, jornada, torn = TORNS.INDIFERENT) {
  const index = tasques.findIndex((tasca, posicio) => posicio >= assignacions.length && tasca.requereixTreballadora)
  if (index < 0) return null

  const tasca = tasques[index]
  const abans = tasques.slice(assignacions.length, index)
  const seguent = tasques.findIndex((tasca, posicio) => posicio > index && tasca.requereixTreballadora)
  const despres = tasques.slice(index + 1, seguent < 0 ? tasques.length : seguent)
  const durada = (llista) => llista.reduce((total, { minuts }) => total + minuts, 0)
  const limits = LIMITS_TORNS[torn]
  // El pas anterior ja inclou el temps d’exposició que segueix la tasca.
  const minim = (assignacions.at(-1)?.fi ?? limits.inici) + durada(abans)
  const iniciLimit = assignacions.length ? minim + minutsMaximsEspera : null
  const maxim = Math.min(limits.fi - tasca.minuts - durada(despres), iniciLimit ?? limits.fi)
  const opcions = jornada.flatMap((treballadora) => {
    const { id } = treballadora
    if ((tasca.treballadoraId && tasca.treballadoraId !== id) || !tasca.candidates.includes(id)) return []

    // Una tasca ha de cabre dins d’un sol torn, igual que a la validació del servidor.
    return treballadora.torns.flatMap((torn) => frangesLliures({ ...treballadora, torns: [torn] }).flatMap((lliure) => {
      const primer = Math.max(lliure.inici, minim)
      const ultim = Math.min(lliure.fi - tasca.minuts, maxim)
      const franges = []
      const primerQuart = Math.ceil(primer / minutsFranja) * minutsFranja
      const despresDelPas = assignacions.length > 0 && primer === minim
      const despresDeCita = primer === lliure.inici && treballadora.ocupades.some(({ fi }) => fi === primer)
      if (primer < primerQuart && primer <= ultim && (primer === torn.inici || despresDeCita || iniciLimit !== null)) {
        franges.push({ id, inici: primer, fi: Math.min(lliure.fi, primerQuart), despresDeCita, despresDelPas })
      }
      for (let inici = primerQuart; inici <= ultim; inici += minutsFranja) {
        franges.push({ id, inici, fi: Math.min(lliure.fi, inici + minutsFranja), despresDelPas: despresDelPas && inici === primer })
      }
      return franges
    }))
  })

  return { tasca, index, opcions, abans, despres, minutsAbans: durada(abans), iniciLimit }
}

export function assignarPas(pas, id, minut) {
  if (!pas.opcions.some((franja) => franja.id === id && franja.inici === minut)) return []

  let inici = minut - pas.minutsAbans
  return [...pas.abans, pas.tasca, ...pas.despres].map((tasca) => {
    const fi = inici + tasca.minuts
    const assignacio = { tarea_id: tasca.id, empleado_id: tasca.requereixTreballadora ? id : null, inici, fi }
    inici = fi
    return assignacio
  })
}

export function mantenirHoraOriginal(tasques, originals, jornada, torn) {
  if (!originals.length || tasques.length !== originals.length) return null
  const tasquesPerId = new Map(tasques.map((tasca) => [tasca.id, tasca]))
  const limits = LIMITS_TORNS[torn]
  const assignacions = []
  let finalAnterior = originals[0].inici
  let finalOriginal = finalAnterior

  for (const original of originals) {
    const tasca = tasquesPerId.get(original.id)
    if (!tasca) return null
    tasquesPerId.delete(original.id)

    // Conservem l’inici de la cita i escurcem les pauses antigues que superen el límit.
    const espera = Math.min(original.inici - finalOriginal, minutsMaximsEspera)
    const inici = finalAnterior + (tasca.requereixTreballadora ? espera : 0)
    const fi = inici + tasca.minuts
    if (inici < limits.inici || inici < finalAnterior || !(fi > inici && fi <= limits.fi)) return null

    let treballadora = null
    if (tasca.requereixTreballadora) {
      const candidates = tasca.treballadoraId ? [tasca.treballadoraId] : [original.treballadoraId, ...tasca.candidates]
      treballadora = candidates.find((id) => tasca.candidates.includes(id) && jornada.some((persona) =>
        persona.id === id && persona.torns.some((torn) => frangesLliures({ ...persona, torns: [torn] })
          .some((lliure) => inici >= lliure.inici && fi <= lliure.fi))))
      if (!treballadora) return null
    }

    assignacions.push({ tarea_id: tasca.id, empleado_id: treballadora, inici, fi })
    finalAnterior = fi
    finalOriginal = original.fi
  }

  return assignacions.some(({ empleado_id }) => empleado_id) ? assignacions : null
}

function hiCapLaCita(jornada, tasques, torn) {
  if (!tasques.length) return false
  const provats = new Set()

  function completar(assignacions) {
    if (assignacions.length === tasques.length) return true

    // Les opcions següents depenen de quantes tasques s’han fet i de quan acaben.
    const clau = `${assignacions.length}:${assignacions.at(-1)?.fi}`
    if (provats.has(clau)) return false
    provats.add(clau)

    const pas = prepararPas(tasques, assignacions, jornada, torn)
    return pas?.opcions.some(({ id, inici }) => completar([...assignacions, ...assignarPas(pas, id, inici)])) ?? false
  }

  return completar([])
}

export async function cercarDiaDisponible(data, { tasques, torn }, direccio, signal, citaOmesa) {
  const anterior = direccio === 'anterior'
  const teHores = ({ jornada }) => hiCapLaCita(jornada, tasques, torn)
  for (let dies = 1; dies <= diesMaximCerca; dies += diesPerConsulta) {
    const nombreDies = Math.min(diesPerConsulta, diesMaximCerca - dies + 1)
    const inici = sumarDies(data, anterior ? 1 - dies - nombreDies : dies)
    const { dies: jornades } = await carregarJornades(inici, nombreDies, torn, signal, { perData: true, citaOmesa })
    signal.throwIfAborted()
    const coincidencia = anterior ? jornades.findLast(teHores) : jornades.find(teHores)
    if (coincidencia) return coincidencia.data
  }

  return null
}
