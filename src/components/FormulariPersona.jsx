import { useEffect, useRef, useState } from 'react'
import { fetchTabla, InsertTabla, UpdateTabla } from '../utils/supabase.js'
import { guardarPersona, prepararPersona } from '../utils/persones.js'
import { carregarTasquesTreballador, guardarTreballador } from '../utils/tasquesTreballador.js'
import './FormulariPersona.css'

// Comparte las comprobaciones y el aspecto de los formularios de clientes y trabajadores.
export default function FormulariPersona({ persona, treballador = false, onGuardat, onCancelar, textGuardar = 'Guardar', descripcio }) {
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
  const [tasques, setTasques] = useState(null)
  const [reintent, setReintent] = useState(0)
  const idTreballador = persona?.id ?? anterior?.id ?? null
  const tasquesPreparades = !treballador || (tasques?.empleadoId === idTreballador && !tasques.error)
  useEffect(() => {
    if (!treballador) return
    const controller = new AbortController()
    carregarTasquesTreballador(idTreballador, controller.signal)
      .then(dades => { if (!controller.signal.aborted) setTasques({ ...dades, empleadoId: idTreballador }) })
      .catch(() => { if (!controller.signal.aborted) setTasques({ empleadoId: idTreballador, error: true }) })
    return () => controller.abort()
  }, [treballador, idTreballador, reintent])
  const bloquejat = useRef(false)
  const titol = `${persona ? 'Editar' : 'Crear'} ${treballador ? 'Treballador' : 'Client'}`
  const recuperables = treballador && !persona && !anterior ? duplicats.filter(p => p.fecha_baja) : []
  const coincidenciesActuals = duplicats.filter(p => !recuperables.includes(p))

  // Recoge lo que escribimos y limpia el error anterior.
  const handleChange = ({ target: { name, value, type, checked } }) => {
    setFormulari(prev => ({ ...prev, [name]: type === 'checkbox' ? checked : value }))
    setError('')
  }

  // Valida, avisa de duplicados y sale solo cuando el guardado ha ido bien.
  const handleGuardar = async (confirmat = false) => {
    if (bloquejat.current || !tasquesPreparades) return
    bloquejat.current = true
    setGuardando(true)
    setError('')
    try {
      const dades = prepararPersona(formulari)
      if (treballador) dades.tasques = tasques.seleccionades
      const resultat = await guardarPersona({
        tabla: treballador ? 'empleados' : 'clientes', dades, persona: persona ?? (treballador ? anterior : null), confirmat,
        reactivar: treballador && !!anterior,
        consultar: fetchTabla,
        insertar: treballador ? (_, fila) => guardarTreballador(fila) : InsertTabla,
        actualizar: treballador ? (_, fila) => guardarTreballador(fila) : UpdateTabla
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
    if (!duplicats.length) void handleGuardar()
  }

  const recuperar = (p, copiar) => {
    if (!treballador) return
    setAnterior(p)
    setFormulari(prev => ({
      ...(copiar ? { nombre: p.nombre, apellidos: p.apellidos, telefono: p.telefono ?? '', email: p.email ?? '' } : prev),
      activo: true
    }))
    setDuplicats([])
  }

  return (
    <form className='formulari-persona' onSubmit={handleSubmit} noValidate aria-label={titol}>
      <div className='formulari-persona-camps'>
      <h2>{titol}</h2>
      {descripcio && <p>{descripcio}</p>}
      {treballador && anterior && <p role='status'>Reactivant la fitxa anterior. Es conservarà l’historial. Revisa les dades i prem Guardar.</p>}
      <fieldset disabled={guardando || duplicats.length > 0}>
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
        {treballador && <section className='tasques-treballador' aria-label='Tasques que pot fer'>
          <h3>Tasques que pot fer</h3>
          <p>Marca les tasques que pot fer de cada servei. Les exposicions no necessiten treballador.</p>
          {tasques?.error ? <p role='alert'>No s’han pogut carregar les tasques. <button type='button' onClick={() => setReintent(n => n + 1)}>Tornar a provar</button></p>
            : !tasquesPreparades ? <p role='status'>Carregant tasques...</p>
              : <>
                {tasques.grups.map(grup => <fieldset key={grup.id}>
                  <legend>{grup.nom}</legend>
                  {grup.tasques.map(tasca => <label className='tasca-checkbox' key={tasca.id}>
                    <input type='checkbox' checked={tasques.seleccionades.includes(tasca.id)} onChange={({ target: { checked } }) => {
                      setTasques(prev => ({ ...prev, seleccionades: checked ? [...prev.seleccionades, tasca.id] : prev.seleccionades.filter(id => id !== tasca.id) }))
                      setError('')
                    }} />
                    <span>{tasca.nombre}</span>
                  </label>)}
                </fieldset>)}
                {!tasques.seleccionades.length && <p role='status'>Sense tasques assignades, no es podrà seleccionar aquest treballador per a les reserves.</p>}
              </>}
        </section>}
      </fieldset>
      {error && <p className='mensaje-error' role='alert'>{error}</p>}
      <div className='botons-formulari'>
        <button type='button' onClick={onCancelar} disabled={guardando || duplicats.length > 0}>Cancelar</button>
        <button type='submit' className='boto-guardar' disabled={guardando || duplicats.length > 0 || !tasquesPreparades}>
          {guardando ? 'Guardant...' : textGuardar}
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
