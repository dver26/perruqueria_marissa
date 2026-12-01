import { carregarJornades, frangesLliures, minutsDia, sumarDies } from './jornades.js'

const diesPerConsulta = 7
export const diesMaximCerca = 90

export function prepararPas(tasques, assignacions, jornada) {
  const index = tasques.findIndex((tasca, posicio) => posicio >= assignacions.length && tasca.requereixTreballadora)
  if (index < 0) return null

  const tasca = tasques[index]
  const abans = tasques.slice(assignacions.length, index)
  const seguent = tasques.findIndex((tasca, posicio) => posicio > index && tasca.requereixTreballadora)
  const despres = tasques.slice(index + 1, seguent < 0 ? tasques.length : seguent)
  const durada = (llista) => llista.reduce((total, { minuts }) => total + minuts, 0)
  const minim = (assignacions.at(-1)?.fi ?? 0) + durada(abans)
  const maxim = minutsDia - tasca.minuts - durada(despres)
  const opcions = jornada.flatMap((treballadora) => {
    const { id } = treballadora
    if ((tasca.treballadoraId && tasca.treballadoraId !== id) || !tasca.candidates.includes(id)) return []

    // Una tasca ha de cabre dins d’un sol torn, igual que a la validació del servidor.
    return treballadora.torns.flatMap((torn) => frangesLliures({ ...treballadora, torns: [torn] }))
      .map((franja) => ({
        ...franja, id, minim: Math.max(franja.inici, minim), maxim: Math.min(franja.fi - tasca.minuts, maxim)
      })).filter((franja) => franja.minim <= franja.maxim)
  })

  return { tasca, index, opcions, abans, despres, minutsAbans: durada(abans) }
}

export function assignarPas(pas, id, minut) {
  if (!Number.isInteger(minut) ||
    !pas.opcions.some((franja) => franja.id === id && franja.minim <= minut && minut <= franja.maxim)) return []

  let inici = minut - pas.minutsAbans
  return [...pas.abans, pas.tasca, ...pas.despres].map((tasca) => {
    const fi = inici + tasca.minuts
    const assignacio = { tarea_id: tasca.id, empleado_id: tasca.requereixTreballadora ? id : null, inici, fi }
    inici = fi
    return assignacio
  })
}

function hiCapLaCita(jornada, tasques) {
  let assignacions = []
  let pas = prepararPas(tasques, assignacions, jornada)
  if (!pas) return false
  while (pas) {
    const primera = pas.opcions.reduce((millor, franja) =>
      !millor || franja.minim < millor.minim ? franja : millor, null)
    if (!primera) return false
    assignacions = [...assignacions, ...assignarPas(pas, primera.id, primera.minim)]
    pas = prepararPas(tasques, assignacions, jornada)
  }
  return assignacions.length === tasques.length
}

export async function cercarDiaDisponible(data, { tasques, torn }, direccio, signal, citaOmesa) {
  const anterior = direccio === 'anterior'
  const teHores = ({ jornada }) => hiCapLaCita(jornada, tasques)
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
