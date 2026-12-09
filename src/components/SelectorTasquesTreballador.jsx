export default function SelectorTasquesTreballador({ tasques, onCanviar, onReintentar }) {
  if (!tasques) return <p role='status'>Carregant les tasques…</p>
  if (tasques.error) return <p role='alert'>No s’han pogut carregar les tasques. <button type='button' onClick={onReintentar}>Tornar a provar</button></p>
  const { grups, seleccionades } = tasques
  const ids = grups.flatMap(grup => grup.tasques.map(tasca => tasca.id))

  return (
    <div className='tasques-treballador'>
      <div className='tasques-treballador-capcalera'>
        <p>Marca les tasques que pot fer de cada servei.</p>
        {ids.length > 0 && <button type='button' className='boto-seleccionar-tasques'
          disabled={ids.every(id => seleccionades.includes(id))}
          onClick={() => onCanviar(prev => [...new Set([...prev, ...ids])])}>Seleccionar totes</button>}
      </div>
      {grups.map(grup => <fieldset key={grup.id}>
        <legend>{grup.nom}</legend>
        {grup.tasques.map(tasca => <label className='tasca-checkbox' key={tasca.id}>
          <input type='checkbox' checked={seleccionades.includes(tasca.id)} onChange={({ target: { checked } }) => {
            onCanviar(prev => checked ? [...prev, tasca.id] : prev.filter(id => id !== tasca.id))
          }} />
          <span>{tasca.nombre}</span>
        </label>)}
      </fieldset>)}
      {!seleccionades.length && <p role='status'>Sense tasques assignades, no es podrà seleccionar aquest treballador per a les reserves.</p>}
    </div>
  )
}
