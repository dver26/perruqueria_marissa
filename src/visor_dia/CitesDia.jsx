import { useEffect, useRef, useState } from 'react'
import Confirmacio from '../components/Confirmacio.jsx'
import { useAppContext } from '../context/useAppContext.js'
import { carregarCatalegReserva } from '../utils/catalegReserva.js'
import { ACTIONS, PANTALLAS, RESERVA_BUIDA, TORNS } from '../utils/consts.js'
import { formatDataLocal, franjaDelDia } from '../utils/jornades.js'
import { supabase } from '../utils/supabase.js'

const hora = (data) => data.slice(11, 16)
const errorCites = 'No s’han pogut carregar les cites del dia.'
const migracioPendent = 'Cal aplicar la migració de cites a Supabase per veure, editar i eliminar les cites.'

export default function CitesDia({ data, idsCites, colorCita, onEliminada, onCanviarOcupat }) {
  const { dispatch } = useAppContext()
  const [cites, setCites] = useState(null)
  const [seleccio, setSeleccio] = useState(null)
  const [edicio, setEdicio] = useState(null)
  const [carregantEdicio, setCarregantEdicio] = useState(false)
  const [errorEdicio, setErrorEdicio] = useState('')
  const [eliminant, setEliminant] = useState(false)
  const [errorCarrega, setErrorCarrega] = useState('')
  const [errorEliminacio, setErrorEliminacio] = useState('')
  const bloqueig = useRef(false)
  const citesVisibles = idsCites ? cites?.filter(({ id }) => idsCites.has(id)) : cites

  useEffect(() => {
    const control = new AbortController()
    supabase.rpc('llistar_cites_perruqueria', { p_dia: formatDataLocal.format(data) })
      .abortSignal(control.signal)
      .then(({ data, error }) => {
        if (control.signal.aborted) return
        if (error) {
          setErrorCarrega(error.code === 'PGRST202' ? migracioPendent : errorCites)
        } else {
          setCites(data)
        }
      }, () => { if (!control.signal.aborted) setErrorCarrega(errorCites) })
    return () => control.abort()
  }, [data])

  async function editar(nomesHorari) {
    if (bloqueig.current) return
    const { cita, nomClient, nomServei } = edicio
    const serveis = [...new Set([
      ...cita.tasques.map(({ servei }) => servei), ...cita.serveis.map(({ id }) => id)
    ].filter(Boolean))]
    let tasques = cita.tasques
    if (nomesHorari) {
      bloqueig.current = true
      setCarregantEdicio(true)
      setErrorEdicio('')
      try {
        const cataleg = await carregarCatalegReserva(serveis, AbortSignal.timeout(15000), { ambDuracions: false })
        const desades = new Map(cita.tasques.map((tasca) => [tasca.id, tasca]))
        if (!cataleg.length || cataleg.length !== cita.tasques.length || cataleg.some(({ id }) => {
          const minuts = desades.get(id)?.minuts
          return !Number.isInteger(minuts) || minuts < 1
        })) {
          setErrorEdicio('No es poden recuperar totes les durades de la cita. Tria «Durada» per tornar-la a configurar.')
          return
        }
        tasques = cataleg.map((tasca) => {
          const { minuts, treballadoraId } = desades.get(tasca.id)
          return { ...tasca, minuts, treballadoraId }
        })
      } catch (error) {
        console.error('Error carregant l’edició de l’horari:', error)
        setErrorEdicio('No s’ha pogut preparar l’horari. Torna-ho a provar.')
        return
      } finally {
        bloqueig.current = false
        setCarregantEdicio(false)
      }
    }
    const dia = formatDataLocal.format(data)
    dispatch({
      type: ACTIONS.ACTUALITZAR,
      payload: {
        ...RESERVA_BUIDA,
        citaOriginal: cita.id,
        tasquesCitaOriginal: nomesHorari ? null : cita.tasques.map(({ id, inici, fi, treballadoraId }) => ({
          id, treballadoraId, ...franjaDelDia({ fecha_inicio: inici, fecha_fin: fi }, dia)
        })),
        revisioCitaOriginal: cita.revisio_reserva,
        nomesHorari,
        data,
        dataResum: data,
        idReserva: crypto.randomUUID(),
        idClientReserva: cita.cliente_id,
        nomClientReserva: nomClient,
        servei: { id: serveis[0], ids: serveis, nombre: nomServei },
        torn: TORNS.INDIFERENT,
        configuracioReserva: { idServei: serveis[0], serveis, tasques, torn: TORNS.INDIFERENT },
        pantalla: nomesHorari ? PANTALLAS.CALENDARI : PANTALLAS.CONFIGURACIO_CITA,
        missatgeReserva: null
      }
    })
  }

  async function eliminar() {
    if (bloqueig.current) return
    bloqueig.current = true
    setEliminant(true)
    setErrorEliminacio('')
    onCanviarOcupat(true)
    let eliminada = false
    try {
      const { error } = await supabase.rpc('eliminar_cita_perruqueria', { p_cita: seleccio.id, p_revisio: seleccio.revisio })
        .abortSignal(AbortSignal.timeout(15000))
      if (error) throw error
      eliminada = true
    } catch (error) {
      console.error('Error eliminant la cita:', error)
      setErrorEliminacio(error.code === 'PGRST202'
        ? 'Cal activar la gestió de cites a Supabase.'
        : error.code === 'P0001' ? error.message : 'No s’ha pogut verificar l’eliminació. Torna-ho a provar.')
    } finally {
      bloqueig.current = false
      setEliminant(false)
      onCanviarOcupat(false)
    }
    if (eliminada) onEliminada()
  }

  return (
    <section className='visor-cites' aria-label='Cites del dia'>
      <h2>Cites del dia</h2>
      {errorCarrega && <p role='alert'>{errorCarrega}</p>}
      {!cites && !errorCarrega && <p role='status'>Carregant les cites…</p>}
      {citesVisibles?.length === 0 && <p>Cap cita programada.</p>}
      {citesVisibles?.length > 0 && <ul>
        {citesVisibles.map((cita, index) => {
          const nomClient = cita.nom_client
          const nomServei = cita.serveis.map(({ nom }) => nom).filter(Boolean).join(' · ') || 'Cita'
          const inici = cita.tasques[0]?.inici
          const fi = cita.tasques.at(-1)?.fi
          return (
            <li key={cita.id} style={{ '--color-cita': colorCita(cita.id, index) }}>
              <div><strong>{nomClient}</strong><span>{inici && fi && <time>{hora(inici)}–{hora(fi)} · </time>}{nomServei}</span></div>
              <button type='button' onClick={() => { setErrorEdicio(''); setEdicio({ cita, nomClient, nomServei }) }}
                disabled={!cita.cliente_id || (!cita.serveis.length && !cita.tasques.length)}
                aria-label={`Editar la cita de ${nomClient}`}>Editar</button>
              <button type='button' onClick={() => { setErrorEliminacio(''); setSeleccio({ id: cita.id, revisio: cita.revisio_reserva, nomClient }) }}
                aria-label={`Eliminar la cita de ${nomClient}`}>Eliminar</button>
            </li>
          )
        })}
      </ul>}
      {edicio && <Confirmacio titol='Què vols editar?' confirmar='Horari'
        alternativa={{ etiqueta: 'Durada', onClick: () => editar(false) }}
        ocupat={carregantEdicio} error={errorEdicio} onConfirmar={() => editar(true)} onCancelar={() => setEdicio(null)}>
        <p>Tria «Durada» per tornar a configurar la cita o «Horari» per triar un altre dia o hora amb les durades actuals.</p>
      </Confirmacio>}
      {seleccio && <Confirmacio titol='Eliminar definitivament la cita?' confirmar='Eliminar cita'
        ocupat={eliminant} error={errorEliminacio} onConfirmar={eliminar} onCancelar={() => setSeleccio(null)}>
        <p>S’eliminarà la cita de <strong>{seleccio.nomClient}</strong> i totes les seves tasques i assignacions.</p>
      </Confirmacio>}
    </section>
  )
}
