import { useEffect, useRef, useState } from 'react'
import { fetchTabla, InsertTabla, UpdateTabla } from '../utils/supabase.js'
import { guardarPersona, prepararPersona } from '../utils/persones.js'
import { guardarTreballador } from '../utils/tasquesTreballador.js'
import { useTasquesTreballador } from '../utils/useTasquesTreballador.js'
import SelectorTasquesTreballador from './SelectorTasquesTreballador.jsx'
import './FormulariPersona.css'

// Comparte las comprobaciones y el aspecto de los formularios de clientes y trabajadores.
export default function FormulariPersona({ persona, treballador = false, onGuardat, onCancelar, textGuardar = 'Guardar' }) {
  const [formulari, setFormulari] = useState(() => ({
    nombre: persona?.nombre ?? '',
    apellidos: persona?.apellidos ?? '',
    telefono: persona?.telefono ?? '',
    email: persona?.email ?? '',
    ...(treballador ? { activo: persona?.activo ?? true } : { observaciones: persona?.observaciones ?? '' })
  }))
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [duplicats, setDuplicats] = useState([])
  const [anterior, setAnterior] = useState(null)
  const [pasTasques, setPasTasques] = useState(false)
  const altaTreballador = treballador && !persona
  const { tasques, canviarSeleccio, reintentar } = useTasquesTreballador(anterior?.id ?? null, altaTreballador)
  const tasquesPreparades = Boolean(tasques && !tasques.error)
  const bloquejat = useRef(false)
  const capcalera = useRef(null)
  const titol = pasTasques ? 'Tasques del treballador' : `${persona ? 'Editar' : 'Crear'} ${treballador ? 'Treballador' : 'Client'}`
  const recuperables = treballador && !persona && !anterior ? duplicats.filter(p => p.fecha_baja) : []
  const coincidenciesActuals = duplicats.filter(p => !recuperables.includes(p))

  useEffect(() => {
    if (altaTreballador) capcalera.current?.focus()
  }, [altaTreballador, pasTasques])

  // Recoge lo que escribimos y limpia el error anterior.
  const handleChange = ({ target: { name, value, type, checked } }) => {
    setFormulari(prev => ({ ...prev, [name]: type === 'checkbox' ? checked : value }))
    setError('')
  }

  // Valida, avisa de duplicados y sale solo cuando el guardado ha ido bien.
  const handleGuardar = async (confirmat = false) => {
    if (bloquejat.current || (altaTreballador && !tasquesPreparades)) return
    bloquejat.current = true
    setGuardando(true)
    setError('')
    try {
      const dades = prepararPersona(formulari)
      if (altaTreballador) dades.tasques = tasques.seleccionades
      const resultat = await guardarPersona({
        tabla: treballador ? 'empleados' : 'clientes', dades, persona: persona ?? (treballador ? anterior : null), confirmat,
        reactivar: treballador && !!anterior,
        consultar: fetchTabla,
        insertar: altaTreballador ? (_, fila) => guardarTreballador(fila) : InsertTabla,
        actualizar: altaTreballador ? (_, fila) => guardarTreballador(fila) : UpdateTabla
      })
      if (resultat.duplicats) {
        setDuplicats(resultat.duplicats)
        return
      }
      setDuplicats([])
      onGuardat(resultat.persona)
    } catch (err) {
      setError(err.message || 'No s’han pogut guardar les dades. Torna-ho a provar.')
      setDuplicats([])
    } finally {
      bloquejat.current = false
      setGuardando(false)
    }
  }

  // Permite guardar con el teclado además de usar el botón.
  const handleSubmit = event => {
    event.preventDefault()
    if (duplicats.length) return
    if (altaTreballador && !pasTasques) {
      try {
        prepararPersona(formulari)
        setError('')
        setPasTasques(true)
      } catch (err) { setError(err.message) }
      return
    }
    void handleGuardar()
  }

  const recuperar = (p, copiar) => {
    if (!treballador) return
    setAnterior(p)
    setFormulari(prev => ({
      ...(copiar ? { nombre: p.nombre, apellidos: p.apellidos, telefono: p.telefono ?? '', email: p.email ?? '' } : prev),
      activo: true
    }))
    setDuplicats([])
    setPasTasques(false)
  }

  return (
    <form className={`formulari-persona${pasTasques ? ' formulari-persona-tasques' : ''}`} onSubmit={handleSubmit} noValidate aria-label={titol}>
      <div className='formulari-persona-camps'>
        <h2 ref={capcalera} tabIndex={altaTreballador ? -1 : undefined}>{titol}</h2>
        {altaTreballador && <p>{pasTasques ? 'Pas 2 de 3 · Tasques' : 'Pas 1 de 3 · Dades personals'}</p>}
        {treballador && anterior && <p role='status'>Reactivant la fitxa anterior. Es conservarà l’historial. Revisa les dades i prem Guardar.</p>}
        <fieldset disabled={guardando || duplicats.length > 0}>
          {pasTasques ? <SelectorTasquesTreballador tasques={tasques} onCanviar={canviarSeleccio} onReintentar={reintentar} /> : <>
            {[
              ['nombre', 'Nom', 'text'], ['apellidos', 'Cognoms', 'text'],
              ['telefono', 'Telèfon', 'tel'], ['email', 'Email', 'email']
            ].map(([name, label, type]) => (
              <label key={name}>
                <span>{label} {name !== 'email' && <span className='obligatori' aria-hidden='true'>*</span>}</span>
                <input name={name} type={type} value={formulari[name]} onChange={handleChange} required={name !== 'email'} />
              </label>
            ))}
            {treballador ? (
              <label className='label-checkbox'>
                <span>Actiu</span>
                <span className='interruptor-actiu'>
                  <input type='checkbox' role='switch' aria-label='Actiu' name='activo' checked={formulari.activo} disabled={!!persona?.en_vacaciones} onChange={handleChange} />
                  <span className='interruptor-pista' aria-hidden='true' />
                </span>
                <span className='estat-actiu' aria-hidden='true'>{formulari.activo ? 'Activat' : 'Desactivat'}</span>
              </label>
            ) : (
              <label>Observacions
                <textarea name='observaciones' value={formulari.observaciones} onChange={handleChange} />
              </label>
            )}
            {treballador && persona?.en_vacaciones && <p>El treballador està de vacances i no es pot activar fins que torni.</p>}
          </>}
        </fieldset>
        {error && <p className='mensaje-error' role='alert'>{error}</p>}
        <div className='botons-formulari'>
          {pasTasques
            ? <button type='button' disabled={guardando || duplicats.length > 0} onClick={() => { setError(''); setPasTasques(false) }}>Enrere</button>
            : <button type='button' disabled={guardando || duplicats.length > 0} onClick={onCancelar}>Cancel·lar</button>}
          <button type='submit' className='boto-guardar' disabled={guardando || duplicats.length > 0 || (pasTasques && !tasquesPreparades)}>
            {guardando ? 'Guardant...' : altaTreballador && !pasTasques ? 'Continuar a les tasques' : textGuardar}
          </button>
        </div>
      </div>
      {duplicats.length > 0 && (
        <div className='avis-duplicats' role='group' aria-label='Avís de duplicats'>
          {coincidenciesActuals.length > 0 && <>
          <p role='alert'>Ja hi ha {treballador ? 'treballadors' : 'clients'} amb el mateix nom i cognoms o telèfon:</p>
          <ul>{coincidenciesActuals.map(p => <li key={p.id}>{p.nombre} {p.apellidos} — {p.telefono}</li>)}</ul>
          </>}
          {recuperables.length > 0 && <>
          <p role='alert'>Aquest treballador ja havia estat aquí. Vols recuperar la seva fitxa?</p>
          <ul className='llista-recuperacio'>{recuperables.map(p => <li key={p.id}>
            {p.nombre} {p.apellidos} — {p.telefono}
            <div className='botons-recuperacio'>
              <button type='button' disabled={guardando} onClick={() => recuperar(p, true)}>Copiar dades anteriors</button>
              <button type='button' disabled={guardando} onClick={() => recuperar(p, false)}>Introduir dades manualment</button>
            </div>
          </li>)}</ul>
          </>}
          {!recuperables.length && <p>Vols guardar igualment?</p>}
          <div className='botons-formulari'>
            <button type='button' autoFocus disabled={guardando} onClick={() => setDuplicats([])}>No, revisar</button>
            {!recuperables.length && <button type='button' className='boto-guardar' disabled={guardando} onClick={() => handleGuardar(true)}>Sí, guardar</button>}
          </div>
        </div>
      )}
    </form>
  )
}
