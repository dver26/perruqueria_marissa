import { useEffect, useRef, useState } from 'react'
import Confirmacio from '../components/Confirmacio.jsx'
import { useAppContext } from '../context/useAppContext.js'
import { ACTIONS, PANTALLAS, RESERVA_BUIDA, TORNS } from '../utils/consts.js'
import { formatDataLocal } from '../utils/jornades.js'
import { supabase } from '../utils/supabase.js'

const hora = (data) => data.slice(11, 16)

export default function CitesDia({ data, onEliminada, onCanviarOcupat }) {
  const { dispatch } = useAppContext()
  const [cites, setCites] = useState(null)
  const [seleccio, setSeleccio] = useState(null)
  const [eliminant, setEliminant] = useState(false)
  const [errorCarrega, setErrorCarrega] = useState(false)
  const [errorEliminacio, setErrorEliminacio] = useState('')
  const bloqueig = useRef(false)

  useEffect(() => {
    const control = new AbortController()
    supabase.rpc('llistar_cites_perruqueria', { p_dia: formatDataLocal.format(data) })
      .abortSignal(control.signal)
      .then(({ data, error }) => {
        if (control.signal.aborted) return
        if (error) {
          setErrorCarrega(true)
        } else {
          setCites(data)
        }
      }, () => { if (!control.signal.aborted) setErrorCarrega(true) })
    return () => control.abort()
  }, [data])

  function editar(cita, nomClient, nomServei) {
    const serveis = [...new Set([
      ...cita.tasques.map(({ servei }) => servei), ...cita.serveis.map(({ id }) => id)
    ].filter(Boolean))]
    dispatch({
      type: ACTIONS.ACTUALITZAR,
      payload: {
        ...RESERVA_BUIDA,
        citaOriginal: cita.id,
        revisioCitaOriginal: cita.revisio_reserva,
        data,
        dataResum: data,
        idReserva: crypto.randomUUID(),
        idClientReserva: cita.cliente_id,
        nomClientReserva: nomClient,
        servei: { id: serveis[0], ids: serveis, nombre: nomServei },
        configuracioReserva: { idServei: serveis[0], serveis, tasques: cita.tasques, torn: TORNS.INDIFERENT },
        pantalla: PANTALLAS.CONFIGURACIO_CITA,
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
      {errorCarrega && <p role='alert'>No s’han pogut carregar les cites del dia.</p>}
      {!cites && !errorCarrega && <p role='status'>Carregant les cites…</p>}
      {cites?.length === 0 && <p>Cap cita programada.</p>}
      {cites?.length > 0 && <ul>
        {cites.map((cita) => {
          const nomClient = cita.nom_client
          const nomServei = cita.serveis.map(({ nom }) => nom).filter(Boolean).join(' · ') || 'Cita'
          const inici = cita.tasques[0]?.inici
          const fi = cita.tasques.at(-1)?.fi
          return (
            <li key={cita.id}>
              <div><strong>{nomClient}</strong><span>{inici && fi && <time>{hora(inici)}–{hora(fi)} · </time>}{nomServei}</span></div>
              <button type='button' onClick={() => editar(cita, nomClient, nomServei)}
                disabled={!cita.cliente_id || (!cita.serveis.length && !cita.tasques.length)}
                aria-label={`Editar la cita de ${nomClient}`}>Editar</button>
              <button type='button' onClick={() => { setErrorEliminacio(''); setSeleccio({ id: cita.id, revisio: cita.revisio_reserva, nomClient }) }}
                aria-label={`Eliminar la cita de ${nomClient}`}>Eliminar</button>
            </li>
          )
        })}
      </ul>}
      {seleccio && <Confirmacio titol='Eliminar definitivament la cita?' confirmar='Eliminar cita'
        ocupat={eliminant} error={errorEliminacio} onConfirmar={eliminar} onCancelar={() => setSeleccio(null)}>
        <p>S’eliminarà la cita de <strong>{seleccio.nomClient}</strong> i totes les seves tasques i assignacions.</p>
      </Confirmacio>}
    </section>
  )
}
