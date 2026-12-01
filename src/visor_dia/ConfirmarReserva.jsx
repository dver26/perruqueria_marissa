import { useEffect, useRef, useState } from 'react'
import { useAppContext } from '../context/useAppContext.js'
import { ACTIONS, PANTALLAS, RESERVA_BUIDA } from '../utils/consts.js'
import { formatDataLocal, formatFranja } from '../utils/jornades.js'
import { cercarDiaDisponible, diesMaximCerca } from '../utils/reserva.js'
import { supabase } from '../utils/supabase.js'

export default function ConfirmarReserva({ data, assignacions, pas, onDesfer, onCanviarDia }) {
  const { state, dispatch } = useAppContext()
  const [error, setError] = useState('')
  const [cercant, setCercant] = useState('')
  const enviant = useRef(false)
  const cerca = useRef(null)
  const configuracio = state.configuracioReserva
  const complet = configuracio.tasques.length > 0 && assignacions.length === configuracio.tasques.length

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

  async function confirmar(event) {
    event.preventDefault()
    if (!complet || enviant.current) return
    enviant.current = true
    setError('')
    dispatch({ type: ACTIONS.ACTUALITZAR, payload: { guardantReserva: true } })
    try {
      const { error } = await supabase.rpc('desar_cita_perruqueria', {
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

  return (
    <form className='visor-confirmar-reserva' onSubmit={confirmar}>
      <p className='visor-pas-reserva' role='status'>
        {pas && <><strong>Tasca {pas.index + 1} de {configuracio.tasques.length} · {pas.tasca.nom} ({pas.tasca.minuts} min)</strong>
          <span>{pas.opcions.length
            ? ' Clica en blau a l’hora d’inici.'
            : ' Cap franja disponible per a aquesta tasca. Pots desfer l’última selecció o canviar de dia.'}</span></>}
        {complet && 'Totes les tasques estan assignades.'}
        {!pas && !complet && 'Aquest servei necessita almenys una tasca assignada a una treballadora.'}
      </p>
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
        {state.guardantReserva ? 'Desant…' : state.citaOriginal ? 'Desar els canvis' : 'Confirmar cita'}
      </button>}
      {cercant && <p role='status'>Cercant disponibilitat…</p>}
      {error && <p className='visor-error-reserva' role='alert'>{error}</p>}
    </form>
  )
}
