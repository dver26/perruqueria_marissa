import { useEffect, useId, useRef, useState } from 'react'
import Confirmacio from '../components/Confirmacio.jsx'
import { useAppContext } from '../context/useAppContext.js'
import { ACTIONS, PANTALLAS, RESERVA_BUIDA } from '../utils/consts.js'
import { formatDataLocal, formatFranja, formatHora } from '../utils/jornades.js'
import { cercarDiaDisponible, diesMaximCerca } from '../utils/reserva.js'
import { supabase } from '../utils/supabase.js'

export default function ConfirmarReserva({ data, assignacions, pas, editantHorari, inicisImmediats = [], onTriarFranja, onDesfer, onCanviarDia }) {
  const { state, dispatch } = useAppContext()
  const [error, setError] = useState('')
  const [cercant, setCercant] = useState('')
  const [citaGuardada, setCitaGuardada] = useState(null)
  const [observacions, setObservacions] = useState('')
  const [guardantObservacions, setGuardantObservacions] = useState(false)
  const [errorObservacions, setErrorObservacions] = useState('')
  const campObservacions = useId()
  const enviant = useRef(false)
  const cerca = useRef(null)
  const configuracio = state.configuracioReserva
  const complet = configuracio.tasques.length > 0 && assignacions.length === configuracio.tasques.length
  const grupsInicis = [
    { etiqueta: 'A continuació', franges: inicisImmediats.filter(({ despresDelPas }) => despresDelPas) },
    { etiqueta: 'Just després d’una cita', franges: inicisImmediats.filter(({ despresDelPas }) => !despresDelPas) }
  ].filter(({ franges }) => franges.length)

  useEffect(() => () => cerca.current?.abort(), [])

  async function cercar(direccio) {
    if (cerca.current || enviant.current) return
    const control = new AbortController()
    cerca.current = control
    setCercant(direccio)
    setError('')
    try {
      const dia = await cercarDiaDisponible(data, configuracio, direccio, control.signal, state.citaOriginal)
      if (dia) onCanviarDia(dia)
      else setError(`No hi ha cap dia disponible en els ${diesMaximCerca} dies de cerca.`)
    } catch (error) {
      if (!control.signal.aborted) {
        console.error('Error cercant disponibilitat:', error)
        setError('No s’ha pogut cercar disponibilitat.')
      }
    } finally {
      if (!control.signal.aborted) {
        cerca.current = null
        setCercant('')
      }
    }
  }

  function acabarReserva() {
    const franja = { inici: assignacions[0].inici, fi: assignacions.at(-1).fi }
    const dia = new Intl.DateTimeFormat('ca-ES', { dateStyle: 'medium' }).format(data)
    dispatch({
      type: ACTIONS.ACTUALITZAR,
      payload: {
        ...RESERVA_BUIDA,
        client: null,
        pantalla: PANTALLAS.INICIO,
        dataCalendariInici: data,
        missatgeReserva: `${state.citaOriginal ? 'Cita actualitzada' : 'Cita confirmada'} per a ${state.nomClientReserva} · ${dia} · ${formatFranja(franja)}`
      }
    })
  }

  async function confirmar(event) {
    event.preventDefault()
    if (!complet || citaGuardada || enviant.current) return
    enviant.current = true
    setError('')
    dispatch({ type: ACTIONS.ACTUALITZAR, payload: { guardantReserva: true } })
    try {
      const { data: citaId, error } = await supabase.rpc('desar_cita_perruqueria', {
        p_reserva: state.idReserva,
        p_client: state.idClientReserva,
        p_serveis: configuracio.serveis,
        p_dia: formatDataLocal.format(data),
        p_torn: configuracio.torn,
        p_tasques: assignacions,
        p_cita_original: state.citaOriginal,
        p_revisio_original: state.revisioCitaOriginal
      }).abortSignal(AbortSignal.timeout(15000))
      if (error) throw error

      if (state.citaOriginal) acabarReserva()
      else setCitaGuardada(citaId ?? state.idReserva)
    } catch (error) {
      console.error('Error desant la cita:', error)
      if (error.code === 'PGRST202') setError('Cal activar la gestió de cites a Supabase.')
      else if (error.code === 'P0001') setError(error.message)
      else setError('No s’ha pogut verificar si s’ha desat. Torna-ho a provar amb la mateixa selecció.')
      dispatch({ type: ACTIONS.ACTUALITZAR, payload: { guardantReserva: false } })
    } finally {
      enviant.current = false
    }
  }

  async function desarObservacions() {
    if (!citaGuardada || enviant.current) return
    const text = observacions.trim()
    if (!text) {
      acabarReserva()
      return
    }

    enviant.current = true
    setGuardantObservacions(true)
    setErrorObservacions('')
    try {
      const { data: desada, error } = await supabase.from('citas').update({ observaciones: text })
        .eq('id', citaGuardada).eq('revisio_reserva', state.idReserva).select('id').maybeSingle()
        .abortSignal(AbortSignal.timeout(15000))
      if (error || !desada) throw error ?? new Error('No s’ha pogut actualitzar la cita desada.')
      acabarReserva()
    } catch (error) {
      console.error('Error desant les observacions de la cita:', error)
      setErrorObservacions('La cita està confirmada. No s’han pogut desar les observacions. Torna-ho a provar o omet-les.')
    } finally {
      enviant.current = false
      setGuardantObservacions(false)
    }
  }

  const dreceresHoraries = grupsInicis.map(({ etiqueta, franges }) => (
    <div className='visor-inicis-immediats' key={etiqueta} role='group' aria-label={etiqueta}>
      <span>{etiqueta}</span>
      {franges.map((franja, i) => <button key={i} type='button' disabled={state.guardantReserva}
        onClick={() => onTriarFranja(franja)}>{formatHora(franja.inici)} · {franja.nom}</button>)}
    </div>
  ))

  return (
    <form className='visor-confirmar-reserva' onSubmit={confirmar}>
      <p className='visor-pas-reserva' role='status'>
        {pas && <><strong>Tasca {pas.index + 1} de {configuracio.tasques.length} · {pas.tasca.nom} ({pas.tasca.minuts} min)</strong>
          <span>{pas.opcions.length
            ? editantHorari ? ' · Tria una franja.' : ' Clica una franja de l’horari. La tasca començarà a l’inici de la franja.'
            : ' Cap franja disponible per a aquesta tasca. Pots desfer l’última selecció o canviar de dia.'}</span></>}
        {complet && 'Totes les tasques estan assignades.'}
        {!pas && !complet && 'Aquest servei necessita almenys una tasca assignada a una treballadora.'}
      </p>
      {editantHorari ? dreceresHoraries.length > 0 && <details className='visor-dreceres-horaries'>
        <summary>Inicis immediats</summary>
        {dreceresHoraries}
      </details> : dreceresHoraries}
      {assignacions.length > 0 && <p className='visor-tasques-triades'>
        {assignacions.map((franja, index) => (
          <span key={index}>{configuracio.tasques[index].nom} {formatFranja(franja)}</span>
        ))}
      </p>}
      {assignacions.length > 0 && <button type='button' disabled={state.guardantReserva || Boolean(cercant)} onClick={() => { setError(''); onDesfer() }}>Desfer l’última selecció</button>}
      {pas && !pas.opcions.length && (
        <>
          <button type='button' disabled={Boolean(cercant)} onClick={() => cercar('anterior')}>Anterior disponible</button>
          <button type='button' disabled={Boolean(cercant)} onClick={() => cercar('seguent')}>Següent disponible</button>
        </>
      )}
      {complet && <button type='submit' disabled={state.guardantReserva}>
        {citaGuardada ? 'Cita confirmada' : state.guardantReserva ? 'Desant…' : state.citaOriginal ? 'Desar els canvis' : 'Confirmar cita'}
      </button>}
      {cercant && <p role='status'>Cercant disponibilitat…</p>}
      {error && <p className='visor-error-reserva' role='alert'>{error}</p>}
      {citaGuardada && <Confirmacio titol='Cita confirmada' confirmar='Desar observacions' textCancelar='Ometre'
        ocupat={guardantObservacions} error={errorObservacions} onConfirmar={desarObservacions} onCancelar={acabarReserva}>
        <label className='visor-camp-observacions' htmlFor={campObservacions}>
          Observacions (opcional)
          <textarea id={campObservacions} rows={3} value={observacions} disabled={guardantObservacions}
            onChange={(event) => { setObservacions(event.target.value); setErrorObservacions('') }} />
        </label>
      </Confirmacio>}
    </form>
  )
}
