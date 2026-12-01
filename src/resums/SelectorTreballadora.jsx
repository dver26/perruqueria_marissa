export default function SelectorTreballadora({ treballadores, id, onCanvi, mostrarTotes = false }) {
  return (
    <label className='selector-treballadora'>
      Treballadora
      <select value={id ?? ''} onChange={(event) => onCanvi(event.target.value)}>
        {mostrarTotes && <option value=''>Totes les treballadores</option>}
        {treballadores.map(({ id, nom }) => <option key={id} value={id}>{nom}</option>)}
      </select>
    </label>
  )
}
