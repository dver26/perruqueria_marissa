import { LIMITS_TORNS, TORNS } from './consts.js'
import { carregarJornades, frangesLliures, sumarDies } from './jornades.js'

const diesPerConsulta = 7
const minutsFranja = 15
export const diesMaximCerca = 90

export function prepararPas(tasques, assignacions, jornada, torn = TORNS.INDIFERENT) {
  const index = tasques.findIndex((tasca, posicio) => posicio >= assignacions.length && tasca.requereixTreballadora)
  if (index < 0) return null

  const tasca = tasques[index]
  const abans = tasques.slice(assignacions.length, index)
  const seguent = tasques.findIndex((tasca, posicio) => posicio > index && tasca.requereixTreballadora)
  const despres = tasques.slice(index + 1, seguent < 0 ? tasques.length : seguent)
  const durada = (llista) => llista.reduce((total, { minuts }) => total + minuts, 0)
  const limits = LIMITS_TORNS[torn]
  const minim = (assignacions.at(-1)?.fi ?? limits.inici) + durada(abans)
  const maxim = limits.fi - tasca.minuts - durada(despres)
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
      if (primer < primerQuart && primer <= ultim && (primer === torn.inici || despresDeCita || despresDelPas)) {
        franges.push({ id, inici: primer, fi: Math.min(lliure.fi, primerQuart), despresDeCita, despresDelPas })
      }
      for (let inici = primerQuart; inici <= ultim; inici += minutsFranja) {
        franges.push({ id, inici, fi: Math.min(lliure.fi, inici + minutsFranja), despresDelPas: despresDelPas && inici === primer })
      }
      return franges
    }))
  })

  return { tasca, index, opcions, abans, despres, minutsAbans: durada(abans) }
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

function hiCapLaCita(jornada, tasques, torn) {
  let assignacions = []
  let pas = prepararPas(tasques, assignacions, jornada, torn)
  if (!pas) return false
  while (pas) {
    const primera = pas.opcions.reduce((millor, franja) =>
      !millor || franja.inici < millor.inici ? franja : millor, null)
    if (!primera) return false
    assignacions = [...assignacions, ...assignarPas(pas, primera.id, primera.inici)]
    pas = prepararPas(tasques, assignacions, jornada, torn)
  }
  return assignacions.length === tasques.length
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
