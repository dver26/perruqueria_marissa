import { useRef, useState } from 'react'
import SelectorTasquesTreballador from '../components/SelectorTasquesTreballador.jsx'
import { useAppContext } from '../context/useAppContext.js'
import { ACTIONS, PANTALLAS } from '../utils/consts.js'
import { guardarTasquesTreballador } from '../utils/tasquesTreballador.js'
import { useTasquesTreballador } from '../utils/useTasquesTreballador.js'
import '../components/FormulariPersona.css'

export default function EditarTasquesTreballador() {
  const { state, dispatch } = useAppContext()
  const persona = state.treballador
  const { tasques, canviarSeleccio, reintentar } = useTasquesTreballador(persona?.id ?? null, Boolean(persona))
  const [guardant, setGuardant] = useState(false)
  const [error, setError] = useState('')
  const bloqueig = useRef(false)
  const tornar = () => dispatch({ type: ACTIONS.ACTUALITZAR, payload: { treballador: null, pantalla: PANTALLAS.INICIO } })

  async function guardar(event) {
    event.preventDefault()
    if (!tasques || tasques.error || bloqueig.current) return
    bloqueig.current = true
    setGuardant(true)
    setError('')
    try {
      await guardarTasquesTreballador(persona.id, tasques.seleccionades)
      tornar()
    } catch (err) {
      setError(err.message || 'No s’han pogut guardar les tasques. Torna-ho a provar.')
    } finally {
      bloqueig.current = false
      setGuardant(false)
    }
  }

  if (!persona) return <button type='button' onClick={tornar}>Tornar a inici</button>
  return (
    <form className='formulari-persona formulari-persona-tasques' onSubmit={guardar} aria-label='Editar tasques'>
      <h2>Editar tasques</h2>
      <p>{persona.nombre} {persona.apellidos}</p>
      <fieldset disabled={guardant}>
        <SelectorTasquesTreballador tasques={tasques} onCanviar={canviarSeleccio} onReintentar={reintentar} />
      </fieldset>
      {error && <p className='mensaje-error' role='alert'>{error}</p>}
      <div className='botons-formulari'>
        <button type='button' disabled={guardant} onClick={tornar}>Cancel·lar</button>
        <button type='submit' className='boto-guardar' disabled={!tasques || tasques.error || guardant}>
          {guardant ? 'Guardant…' : 'Guardar tasques'}
        </button>
      </div>
    </form>
  )
}
