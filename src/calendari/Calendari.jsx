import { useState } from 'react'
import FullCalendar from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/daygrid'
import interactionPlugin from '@fullcalendar/interaction'
import caLocale from '@fullcalendar/core/locales/ca'

import './Calendari.css'
import { useAppContext } from '../context/useAppContext'
import SelectorTreballadora from '../resums/SelectorTreballadora.jsx'
import { ACTIONS, PANTALLAS, RESERVA_BUIDA, TORNS } from '../utils/consts.js'
import { formatDataLocal, percentatgeOcupat } from '../utils/jornades.js'
import { useJornades } from '../utils/useJornades.js'

const nivellsCarrega = [
  { nom: 'Poca', maxim: 24, classe: 'carrega-baixa' },
  { nom: 'Moderada', maxim: 49, classe: 'carrega-moderada' },
  { nom: 'Alta', maxim: 74, classe: 'carrega-alta' },
  { nom: 'Molta', maxim: 100, classe: 'carrega-molta' }
]
const senseHorari = 'carrega-sense-horari'

function Calendari({ inici = false }) {
  const { state, dispatch } = useAppContext()
  const [rang, setRang] = useState(null)
  const { resultat, error } = useJornades(rang?.inici, rang?.nombreDies, TORNS.INDIFERENT, { perData: inici })
  const treballadores = resultat?.treballadores ?? []
  const idDesat = inici ? state.idTreballadoraCalendari : null
  const idTreballadora = !resultat || treballadores.some(({ id }) => id === idDesat) ? idDesat : null
  const ocupacio = new Map(resultat?.dies.map(({ data, jornada }) => [
    formatDataLocal.format(data), percentatgeOcupat(idTreballadora ? jornada.filter(({ id }) => id === idTreballadora) : jornada)
  ]))

  const handleTornarEnrere = () => {
    dispatch({
      type: ACTIONS.ACTUALITZAR,
      payload: state.nomesHorari
        ? { ...RESERVA_BUIDA, pantalla: PANTALLAS.RESUM_DIA }
        : { pantalla: PANTALLAS.CONFIGURACIO_CITA }
    })
  }

  const obrirDia = (data) => {
    dispatch({
      type: ACTIONS.ACTUALITZAR,
      payload: inici
        ? { dataResum: data, idTreballadoraCalendari: idTreballadora, setmanaOrigenResum: null, pantalla: PANTALLAS.RESUM_DIA }
        : { data, pantalla: PANTALLAS.VISOR_DIA }
    })
  }

  const canviarRang = ({ start, startStr, endStr }) => {
    // Els límits són dies de calendari, també quan canvia l’hora d’estiu.
    const nombreDies = (Date.parse(endStr.slice(0, 10)) - Date.parse(startStr.slice(0, 10))) / 86400000
    setRang({ inici: start, nombreDies })
  }

  return (
    <>
      {!inici && (
        <button className='tornar-button' onClick={handleTornarEnrere}>
          {state.nomesHorari ? 'Tornar al resum' : 'Tornar Enrere'}
        </button>
      )}
      <section className='calendari-embolcall' aria-label='Calendari mensual'>
        {inici && <SelectorTreballadora treballadores={treballadores} id={idTreballadora} mostrarTotes
          onCanvi={(id) => dispatch({ type: ACTIONS.ACTUALITZAR, payload: { idTreballadoraCalendari: id || null } })} />}
        <FullCalendar
          plugins={[dayGridPlugin, interactionPlugin]}
          initialView='dayGridMonth'
          initialDate={inici ? state.dataCalendariInici : state.data}
          locale={caLocale}
          firstDay={1}
          height='auto'
          fixedWeekCount={false}
          datesSet={canviarRang}
          navLinks
          navLinkDayClick={obrirDia}
          dateClick={inici ? undefined : ({ date, jsEvent }) => {
            if (!jsEvent.target.closest('[data-navlink]')) obrirDia(date)
          }}
          dayCellClassNames={({ date }) => {
            const percentatge = ocupacio.get(formatDataLocal.format(date))
            if (percentatge === null) return senseHorari
            return nivellsCarrega.find(({ maxim }) => percentatge <= maxim)?.classe ?? ''
          }}
          dayCellContent={({ date, dayNumberText }) => {
            const percentatge = ocupacio.get(formatDataLocal.format(date))
            return (
              <div className='celda-dia'>
                <span className='numero-dia'>{dayNumberText}</span>
                {percentatge === null && <span className='ocupacio-dia' aria-label='Sense horari disponible'>—</span>}
                {typeof percentatge === 'number' && (
                  <span className='ocupacio-dia' aria-label={`${percentatge}% d’ocupació`}>{percentatge}%</span>
                )}
              </div>
            )
          }}
        />
        <ul className='calendari-llegenda' aria-label='Càrrega de feina'>
          {nivellsCarrega.map(({ nom, classe }) => <li className={classe} key={classe}>{nom}</li>)}
          <li className={senseHorari}>Sense horari disponible</li>
        </ul>
        {error && <p className='calendari-estat' role='alert'>No s’ha pogut carregar l’ocupació.</p>}
        {!error && !resultat && <p className='calendari-estat' role='status'>Carregant l’ocupació…</p>}
      </section>
    </>
  )
}

export default Calendari
