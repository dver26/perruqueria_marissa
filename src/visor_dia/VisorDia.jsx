import { useEffect, useState } from 'react'
import { useAppContext } from '../context/useAppContext.js'
import { ACTIONS, LIMITS_TORNS, PANTALLAS, TORNS } from '../utils/consts.js'
import { formatDataLocal, formatFranja, formatHora, minutsDia, retallarFranja, sumarDies, teDurada } from '../utils/jornades.js'
import { useJornades } from '../utils/useJornades.js'
import ConfirmarReserva from './ConfirmarReserva.jsx'
import CitesDia from './CitesDia.jsx'
import { assignarPas, diaActualReserva, mantenirHoraOriginal, minutMinimReserva, prepararPas } from '../utils/reserva.js'
import './VisorDia.css'

const formatData = new Intl.DateTimeFormat('ca-ES', { dateStyle: 'full' })
const pasEscala = 30
const paletaCites = [
  '#b099c7', '#80a6c1', '#cdab70', '#c58a86', '#a6afbd',
  '#cd9b80', '#8d96bd', '#c1ae95', '#ae809e', '#c8b5dc'
]
const horariTorns = {
  [TORNS.MATI]: { etiqueta: 'Matí', inici: 8 * 60, fi: LIMITS_TORNS[TORNS.MATI].fi },
  [TORNS.TARDA]: { etiqueta: 'Tarda', inici: LIMITS_TORNS[TORNS.TARDA].inici, fi: 20 * 60 },
  [TORNS.INDIFERENT]: { etiqueta: 'Tot el dia', inici: 8 * 60, fi: 20 * 60 }
}

function HorarisDia({ data, tornSeleccionat, resum, minutMinim, triantAltraHora, onTriarAltraHora, onCanviarDia, onCanviarOcupat, onActualitzarHora }) {
  const { state } = useAppContext()
  const [revisio, setRevisio] = useState(0)
  const idTreballadora = resum && !state.setmanaOrigenResum ? state.idTreballadoraCalendari : null
  const { resultat, error } = useJornades(data, 1, tornSeleccionat, {
    perData: true, detallDiari: true, citaOmesa: state.citaOriginal,
    totesTreballadores: !resum || Boolean(idTreballadora), revisio
  })
  if (error) return <p className='visor-estat' role='alert'>No s’han pogut carregar els horaris.</p>
  if (!resultat) return <p className='visor-estat' role='status'>Carregant els horaris…</p>
  const { dies: [{ jornada }] } = resultat
  const citesOrdenades = jornada.flatMap(({ ocupades }) => ocupades)
    .sort((a, b) => a.inici - b.inici || String(a.citaId).localeCompare(String(b.citaId)))
  const idsCitesDelDia = [...new Set(citesOrdenades.map(({ citaId }) => citaId).filter((id) => id != null))]
  const indexsCites = new Map(idsCitesDelDia.map((id, index) => [id, index]))
  function colorCita(id, posicioLlista = null) {
    const index = indexsCites.get(id) ?? (posicioLlista === null ? null : indexsCites.size + posicioLlista)
    if (index === null) return undefined
    // Repartim els tons de blau a groc passant pel vermell per evitar els verds.
    const to = (225 + ((index * 0.61803398875) % 1) * 225) % 360
    return paletaCites[index] ?? `oklch(72% 0.085 ${to})`
  }
  const horaris = idTreballadora ? jornada.filter(({ id }) => id === idTreballadora) : jornada
  const idsCites = idTreballadora ? new Set(horaris.flatMap(({ ocupades }) => ocupades.map(({ citaId }) => citaId))) : null
  return <GraellaDia data={data} jornada={horaris} idsCites={idsCites} colorCita={colorCita} resum={resum}
    tornSeleccionat={tornSeleccionat} minutMinim={minutMinim} onActualitzarHora={onActualitzarHora}
    triantAltraHora={triantAltraHora} onTriarAltraHora={(recarregar) => {
      onTriarAltraHora()
      if (recarregar) setRevisio((revisio) => revisio + 1)
    }}
    onCanviarDia={onCanviarDia} onCanviarOcupat={onCanviarOcupat} revisio={revisio}
    onEliminada={() => setRevisio((revisio) => revisio + 1)} />
}

function GraellaDia({ data, jornada, idsCites, colorCita, resum, tornSeleccionat, minutMinim, triantAltraHora, onTriarAltraHora, onCanviarDia, onCanviarOcupat, onActualitzarHora, onEliminada, revisio }) {
  const { state } = useAppContext()
  const [passos, setPassos] = useState([])
  const configuracio = state.configuracioReserva
  const originals = state.tasquesCitaOriginal
  const provarHoraOriginal = !resum && configuracio && originals && !triantAltraHora && !passos.length &&
    formatDataLocal.format(data) === formatDataLocal.format(state.dataResum)
  const provaHoraOriginal = provarHoraOriginal ? {
    inici: originals[0]?.inici,
    assignacions: originals[0]?.inici >= minutMinim
      ? mantenirHoraOriginal(configuracio.tasques, originals, jornada, tornSeleccionat)
      : null
  } : null
  const assignacions = provaHoraOriginal?.assignacions ?? passos.flat()
  const seleccioCaducada = !provaHoraOriginal && assignacions[0]?.inici < minutMinim
  const pas = !resum && configuracio && !seleccioCaducada
    ? prepararPas(configuracio.tasques, assignacions, jornada, tornSeleccionat, minutMinim) : null
  const inicisImmediats = pas?.opcions.filter(({ despresDeCita, despresDelPas }) => despresDeCita || despresDelPas).map((franja) => ({
    ...franja, nom: jornada.find(({ id }) => id === franja.id).nom
  })) ?? []

  function triarFranja(franja) {
    const assignades = assignarPas(pas, franja.id, franja.inici)
    if ((assignacions[0] ?? assignades[0])?.inici < minutMinimReserva(data)) {
      onActualitzarHora()
      return
    }
    if (assignades.length) setPassos([...passos, assignades])
  }

  const franges = jornada.flatMap(({ torns, ocupades }) => [...torns, ...ocupades])
  const limits = horariTorns[tornSeleccionat]
  const primerMinut = franges.length ? Math.min(...franges.map((franja) => franja.inici)) : limits.inici
  const ultimMinut = franges.length ? Math.max(...franges.map((franja) => franja.fi)) : limits.fi
  const inici = tornSeleccionat === TORNS.TARDA ? limits.inici : Math.floor(primerMinut / pasEscala) * pasEscala
  const fi = tornSeleccionat === TORNS.MATI ? limits.fi : Math.ceil(ultimMinut / pasEscala) * pasEscala
  const percentatge = (valor) => `${(valor - inici) / (fi - inici) * 100}%`
  const marques = Array.from({ length: (fi - inici) / pasEscala + 1 }, (_, i) => inici + i * pasEscala)
  const densitatEscala = marques.length > 17 ? 'alta' : marques.length > 11 ? 'mitjana' : 'baixa'
  const situarFranja = (franja) => ({
    '--inici-franja': percentatge(Math.max(inici, franja.inici)),
    '--fi-franja': `calc(100% - ${percentatge(Math.min(fi, franja.fi))})`
  })
  const escalaHoraria = (
    <div className='visor-escala' data-densitat={resum ? undefined : densitatEscala} aria-hidden='true'>
      {marques.map((valor) => (
        <span key={valor} style={{ top: percentatge(valor) }}
          data-minut={valor % 120}>{formatHora(valor)}</span>
      ))}
    </div>
  )

  return (
    <section className='visor-horaris' aria-label='Horaris de les treballadores'>
      {!resum && configuracio && <ConfirmarReserva data={data} pas={pas} assignacions={assignacions}
        provaHoraOriginal={provaHoraOriginal} onTriarAltraHora={onTriarAltraHora}
        minutMinim={minutMinim} seleccioCaducada={seleccioCaducada} onActualitzarHora={onActualitzarHora}
        inicisImmediats={inicisImmediats} onTriarFranja={triarFranja}
        onDesfer={() => setPassos(passos.slice(0, -1))} onReiniciar={() => setPassos([])} onCanviarDia={onCanviarDia} />}
      {!jornada.length && <p className='visor-estat'>No hi ha torns disponibles per a aquest dia.</p>}
      <div className='visor-jornada' style={{ '--columnes-visor': Math.max(1, jornada.length) }}
        tabIndex={resum ? 0 : undefined} role={resum ? 'region' : undefined}
        aria-label={resum ? 'Horari i feines del dia' : undefined}>
        {jornada.length > 0 && <div className='visor-tauler' style={{ '--pas-escala': percentatge(inici + pasEscala), '--trams-visor': marques.length - 1 }}>
          <ul className='visor-treballadores'>
            {jornada.map(({ id, nom, torns, absencies, ocupades }) => {
              const festa = absencies.some(({ tipo, inici, fi }) => tipo === 'vacaciones' && (resum || (inici === 0 && fi === minutsDia)))
              const absenciesVisibles = festa ? [] : absencies
                .map((franja) => retallarFranja(franja, inici, fi)).filter(teDurada)
                .map((franja) => ({ ...franja, etiqueta: franja.motivo?.trim() || 'Absència' }))
              const inicials = nom.split(/\s+/).slice(0, 2).map((part) => part[0]).join('')
              const etiquetaPista = festa ? 'Dia de festa' :
                (!torns.length && !absenciesVisibles.length && !ocupades.length ? 'Sense torn' : '')

              return (
                <li className='visor-treballadora' key={id}>
                  <div className='visor-persona'>
                    <span className='visor-inicials' aria-hidden='true'>{inicials}</span>
                    <h2 title={nom}>{nom}</h2>
                  </div>
                  {escalaHoraria}
                  <div className='visor-pista'>
                    {festa && <span className='visor-absencia' style={situarFranja({ inici, fi })} aria-hidden='true' />}
                    {!festa && torns.map((torn, i) => (
                      <span className='visor-torn' key={i} style={situarFranja(torn)} aria-hidden='true' />
                    ))}
                    {absenciesVisibles.map((franja, i) => (
                      <span className='visor-absencia' key={i} style={situarFranja(franja)}
                        title={`${franja.etiqueta} · ${formatFranja(franja)}`} aria-hidden='true'>
                        <span className='visor-motiu-absencia'>{franja.etiqueta}</span>
                      </span>
                    ))}
                    {pas?.opcions.filter((franja) => franja.id === id).map((franja, index) => (
                      <button key={index} type='button' className='visor-franja-lliure'
                        disabled={state.guardantReserva} onClick={() => triarFranja(franja)}
                        style={situarFranja(franja)} title={formatHora(franja.inici)}
                        aria-label={`${pas.tasca.nom} amb ${nom} a les ${formatHora(franja.inici)}`} />
                    ))}
                    {assignacions.filter(({ empleado_id }) => empleado_id === id).map((franja) => (
                      <span key={franja.tarea_id} className='visor-assignada' style={situarFranja(franja)}>
                        {configuracio.tasques.find(({ id }) => id === franja.tarea_id)?.nom}
                      </span>
                    ))}
                    {ocupades.map((franja, i) => {
                      const etiqueta = [franja.nomClient, franja.tasca ?? 'Cita'].filter(Boolean).join(' · ')
                      return <span className='visor-ocupada' key={i}
                        style={{ ...situarFranja(franja), '--color-cita': colorCita(franja.citaId) }}
                        title={`${etiqueta} · ${formatFranja(franja)}`} aria-hidden={resum || undefined}>
                        <span className='visor-nom-tasca'>{etiqueta}</span>
                      </span>
                    })}
                    {etiquetaPista && <span className='visor-etiqueta-pista'>{etiquetaPista}</span>}
                  </div>
                  {!festa && (torns.length > 0 || absenciesVisibles.length > 0) && (
                    <div className='visor-resum-franges'>
                      {!festa && torns.length > 0 && <span>{torns.map(formatFranja).join(' · ')}</span>}
                      {absenciesVisibles.map((franja, i) => (
                        <span className='visor-text-absencia' key={i}>{franja.etiqueta} · {formatFranja(franja)}</span>
                      ))}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </div>}
        {resum && <>
          {revisio > 0 && <p className='visor-cita-eliminada' role='status'>Cita eliminada.</p>}
          <CitesDia data={data} idsCites={idsCites} colorCita={colorCita} onEliminada={onEliminada} onCanviarOcupat={onCanviarOcupat} />
        </>}
        {resum && jornada.length > 0 && (
          <section className='visor-detall'>
            <h2>Feines del dia</h2>
            <div className='visor-feines-grups'>
              {jornada.map(({ id, nom, ocupades }) => (
                <section key={id}>
                  <h3>{nom}</h3>
                  {ocupades.length > 0 ? (
                    <ul className='visor-feines'>
                      {ocupades.map((franja, i) => (
                        <li key={i} style={{ '--color-cita': colorCita(franja.citaId) }}>
                          <time>{formatFranja(franja)}</time>
                          <strong>{franja.tasca ?? 'Cita'}</strong>
                          {franja.nomClient && <span className='visor-feina-client'>{franja.nomClient}</span>}
                          {franja.servei && franja.servei !== franja.tasca && <span>{franja.servei}</span>}
                          {franja.observacions && <span className='visor-feina-observacions'>Observacions · {franja.observacions}</span>}
                        </li>
                      ))}
                    </ul>
                  ) : <p>Cap feina programada.</p>}
                </section>
              ))}
            </div>
          </section>
        )}
      </div>
      <div className='visor-llegenda' aria-label='Llegenda'>
        {!resum && <span><i className='visor-clau-lliure' />Franja disponible</span>}
        <span><i className='visor-clau-torn' />{resum ? 'Horari de treball' : 'Franja no disponible'}</span>
        <span><i className='visor-clau-ocupada' />Cita ocupada</span>
        <span><i className='visor-clau-absencia' />Absència</span>
      </div>
    </section>
  )
}

export default function VisorDia({ resum = false, avisReserva = null }) {
  const { state, dispatch } = useAppContext()
  const [eliminant, setEliminant] = useState(false)
  const [triantAltraHora, setTriantAltraHora] = useState(false)
  const [ara, setAra] = useState(() => new Date())
  const [data, setData] = useState(() => (resum ? state.dataResum : state.data) ?? new Date())
  const tornSeleccionat = resum ? TORNS.INDIFERENT : (state.torn ?? TORNS.INDIFERENT)
  const tornarASetmana = resum && Boolean(state.setmanaOrigenResum)
  const avui = diaActualReserva(ara)

  useEffect(() => {
    if (resum) return
    const actualitzarHora = () => setAra(new Date())
    const interval = window.setInterval(actualitzarHora, 15000)
    window.addEventListener('focus', actualitzarHora)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', actualitzarHora)
    }
  }, [resum])

  function canviarDia(dia) {
    const diaActual = diaActualReserva()
    setData(!resum && dia < diaActual ? diaActual : dia)
  }

  const tornarEnrere = () => {
    const pantallaResum = tornarASetmana ? PANTALLAS.RESUM_SETMANAL : PANTALLAS.INICIO
    dispatch({
      type: ACTIONS.ACTUALITZAR,
      payload: resum
        ? { pantalla: pantallaResum, dataResum: data, ...(!tornarASetmana && { dataCalendariInici: data }) }
        : { pantalla: PANTALLAS.CALENDARI, data }
    })
  }

  return (
    <main className={`visor-dia visor-compacte ${resum ? 'visor-diari' : 'visor-reserva'}`}>
      <header className='visor-capcalera'>
        <button className='visor-enrere' type='button' onClick={tornarEnrere} disabled={state.guardantReserva || eliminant}>
          <span aria-hidden='true'>←</span> {tornarASetmana ? 'Setmana' : 'Calendari'}
        </button>
        <div className='visor-navegacio'>
          {(resum || tornSeleccionat !== TORNS.INDIFERENT) && (
            <span className='visor-torn-seleccionat'>{resum ? 'Resum diari' : horariTorns[tornSeleccionat].etiqueta}</span>
          )}
          <button type='button' aria-label='Dia anterior' onClick={() => canviarDia(sumarDies(data, -1))}
            disabled={state.guardantReserva || eliminant || (!resum && sumarDies(data, 0) <= avui)}>‹</button>
          <button type='button' aria-label='Dia següent' onClick={() => canviarDia(sumarDies(data, 1))} disabled={state.guardantReserva || eliminant}>›</button>
        </div>
        <h1>{formatData.format(data)}</h1>
        {avisReserva}
      </header>
      <HorarisDia key={formatDataLocal.format(data)} data={data} tornSeleccionat={tornSeleccionat} resum={resum}
        minutMinim={resum ? 0 : minutMinimReserva(data, ara)} onActualitzarHora={() => setAra(new Date())}
        triantAltraHora={triantAltraHora} onTriarAltraHora={() => { setTriantAltraHora(true); canviarDia(data) }}
        onCanviarDia={canviarDia} onCanviarOcupat={setEliminant} />
    </main>
  )
}
