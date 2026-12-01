import { useState } from 'react'
import FullCalendar from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/daygrid'
import interactionPlugin from '@fullcalendar/interaction'
import caLocale from '@fullcalendar/core/locales/ca'

import './Calendari.css'
import { useAppContext } from '../context/useAppContext'
import { ACTIONS, PANTALLAS, TORNS } from '../utils/consts.js'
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
  const { resultat, error } = useJornades(rang?.inici, rang?.nombreDies, TORNS.INDIFERENT)
  const ocupacio = new Map(resultat?.dies.map(({ data, jornada }) => [
    formatDataLocal.format(data), percentatgeOcupat(jornada)
  ]))

  const handleTornarEnrere = () => {
    dispatch({
      type: ACTIONS.ACTUALITZAR,
      payload: { pantalla: PANTALLAS.CONFIGURACIO_CITA }
    })
  }

  const obrirDia = (data) => {
    dispatch({
      type: ACTIONS.ACTUALITZAR,
      payload: inici
        ? { dataResum: data, setmanaOrigenResum: null, pantalla: PANTALLAS.RESUM_DIA }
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
        <button className='tornar-button' onClick={handleTornarEnrere}>Tornar Enrere</button>
      )}
      <section className={`calendari-embolcall${inici ? ' calendari-inici' : ''}`} aria-label='Calendari mensual'>
        <FullCalendar
          plugins={[dayGridPlugin, interactionPlugin]}
          initialView='dayGridMonth'
          initialDate={inici ? state.dataCalendariInici : state.data}
          locale={caLocale}
          firstDay={1}
          height='auto'
          fixedWeekCount={false}
          datesSet={inici ? canviarRang : undefined}
          navLinks
          navLinkDayClick={obrirDia}
          dateClick={inici ? undefined : ({ date, jsEvent }) => {
            if (!jsEvent.target.closest('[data-navlink]')) obrirDia(date)
          }}
          dayCellClassNames={inici ? ({ date }) => {
            const percentatge = ocupacio.get(formatDataLocal.format(date))
            if (percentatge === null) return senseHorari
            return nivellsCarrega.find(({ maxim }) => percentatge <= maxim)?.classe ?? ''
          } : undefined}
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
        {inici && (
          <>
            <ul className='calendari-llegenda' aria-label='Càrrega de feina'>
              {nivellsCarrega.map(({ nom, classe }) => <li className={classe} key={classe}>{nom}</li>)}
              <li className={senseHorari}>Sense horari disponible</li>
            </ul>
            {error && <p className='calendari-estat' role='alert'>No s’ha pogut carregar l’ocupació.</p>}
            {!error && !resultat && <p className='calendari-estat' role='status'>Carregant l’ocupació…</p>}
          </>
        )}
      </section>
    </>
  )
}

export default Calendari
