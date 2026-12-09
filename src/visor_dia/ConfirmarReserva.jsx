import { useEffect, useId, useRef, useState } from 'react'
import Confirmacio from '../components/Confirmacio.jsx'
import { useAppContext } from '../context/useAppContext.js'
import { ACTIONS, PANTALLAS, RESERVA_BUIDA } from '../utils/consts.js'
import { formatDataLocal, formatFranja, formatHora, minutsDia } from '../utils/jornades.js'
import { cancelarReserva, cercarDiaDisponible, diaActualReserva, diesMaximCerca, errorHoraPassada, minutMinimReserva } from '../utils/reserva.js'
import { supabase } from '../utils/supabase.js'

function indicacioPas({ opcions, iniciLimit }) {
  if (iniciLimit !== null && iniciLimit < minutsDia) {
    const horaLimit = formatHora(iniciLimit)
    return opcions.length
      ? ` · Tria una hora en verd fins a les ${horaLimit}.`
      : ` · No hi ha cap hora disponible fins a les ${horaLimit}. Desfés l’última selecció per provar una altra hora.`
  }
  return opcions.length
    ? ' · Tria una hora en verd.'
    : ' · No hi ha hores disponibles per a aquesta tasca. Pots canviar de dia o desfer l’última selecció.'
}

export default function ConfirmarReserva({ data, assignacions, pas, provaHoraOriginal, minutMinim, seleccioCaducada, onTriarAltraHora, inicisImmediats = [], onTriarFranja, onDesfer, onReiniciar, onCanviarDia, onActualitzarHora }) {
  const { state, dispatch } = useAppContext()
  const [error, setError] = useState('')
  const [horaOriginalOcupada, setHoraOriginalOcupada] = useState(false)
  const [cercant, setCercant] = useState('')
  const [citaGuardada, setCitaGuardada] = useState(null)
  const [observacions, setObservacions] = useState('')
  const [guardantObservacions, setGuardantObservacions] = useState(false)
  const [errorObservacions, setErrorObservacions] = useState('')
  const campObservacions = useId()
  const enviant = useRef(false)
  const cerca = useRef(null)
  const configuracio = state.configuracioReserva
  const complet = !seleccioCaducada && configuracio.tasques.length > 0 && assignacions.length === configuracio.tasques.length
  const mantenintHora = Boolean(provaHoraOriginal?.assignacions) && !horaOriginalOcupada
  const horaOriginalPassada = provaHoraOriginal?.inici < minutMinim
  const cercarAltresDies = pas && (!pas.opcions.length || (state.tasquesCitaOriginal && !assignacions.length))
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
    if (assignacions[0].inici < minutMinimReserva(data)) {
      setError(errorHoraPassada)
      onActualitzarHora()
      return
    }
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
      else if (error.code === 'P0001' && error.message === errorHoraPassada) {
        setError(errorHoraPassada)
        if (mantenintHora) setHoraOriginalOcupada(true)
        onActualitzarHora()
      } else if (error.code === 'P0001' && mantenintHora && error.message.startsWith('La franja ja no està disponible.')) {
        setHoraOriginalOcupada(true)
      } else if (error.code === 'P0001') setError(error.message)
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

  if (provaHoraOriginal) {
    function buscarAltraHora() {
      setError('')
      onTriarAltraHora(horaOriginalOcupada)
    }

    return (
      <Confirmacio ampla
        titol={horaOriginalPassada ? 'L’hora original ja ha passat'
          : mantenintHora ? 'Es pot mantenir el dia i l’hora' : 'La nova durada no hi cap a l’hora original'}
        confirmar={mantenintHora ? 'Acceptar i desar' : 'Buscar una altra hora'}
        alternativa={mantenintHora ? { etiqueta: 'Buscar una altra hora', onClick: buscarAltraHora } : undefined}
        textCancelar='Deixar la cita com està' ocupat={state.guardantReserva} error={error}
        onConfirmar={mantenintHora ? confirmar : buscarAltraHora} onCancelar={() => cancelarReserva(state, dispatch)}>
        {mantenintHora ? (
          <p>Amb la nova durada, la cita començarà a les <strong>{formatHora(assignacions[0].inici)}</strong> i acabarà a les <strong>{formatHora(assignacions.at(-1).fi)}</strong>, el mateix dia.</p>
        ) : (
          <p>{!horaOriginalPassada && Number.isInteger(provaHoraOriginal.inici) && <>L’hora de les <strong>{formatHora(provaHoraOriginal.inici)}</strong> no està disponible amb la nova durada. </>}
            Pots mirar altres hores o deixar la cita com està.</p>
        )}
      </Confirmacio>
    )
  }

  return (
    <form className='visor-confirmar-reserva' onSubmit={confirmar}>
      <p className='visor-pas-reserva' role='status'>
        {pas && <><strong>Tasca {pas.index + 1} de {configuracio.tasques.length} · {pas.tasca.nom} ({pas.tasca.minuts} min)</strong>
          <span>{indicacioPas(pas)}</span></>}
        {complet && 'Totes les tasques estan assignades.'}
        {seleccioCaducada && 'L’hora que havies triat ja ha passat. Torna a començar per triar una hora disponible.'}
        {!pas && !complet && !seleccioCaducada && 'Aquest servei necessita almenys una tasca assignada a una treballadora.'}
      </p>
      {dreceresHoraries.length > 0 && <details className='visor-dreceres-horaries'>
        <summary>Inicis immediats</summary>
        {dreceresHoraries}
      </details>}
      {assignacions.length > 0 && <p className='visor-tasques-triades'>
        {assignacions.map((franja) => (
          <span key={franja.tarea_id}>{configuracio.tasques.find(({ id }) => id === franja.tarea_id)?.nom} {formatFranja(franja)}</span>
        ))}
      </p>}
      {seleccioCaducada
        ? <button type='button' disabled={state.guardantReserva} onClick={() => { setError(''); onReiniciar() }}>Tornar a començar</button>
        : assignacions.length > 0 && <button type='button' disabled={state.guardantReserva || Boolean(cercant)} onClick={() => { setError(''); onDesfer() }}>Desfer l’última selecció</button>}
      {cercarAltresDies && (
        <>
          {formatDataLocal.format(data) > formatDataLocal.format(diaActualReserva()) && (
            <button type='button' disabled={Boolean(cercant)} onClick={() => cercar('anterior')}>Buscar un dia anterior</button>
          )}
          <button type='button' disabled={Boolean(cercant)} onClick={() => cercar('seguent')}>Buscar un dia posterior</button>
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
