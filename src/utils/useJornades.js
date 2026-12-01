import { useEffect, useState } from 'react'
import { carregarJornades } from './jornades.js'

export function useJornades(data, nombreDies, tornSeleccionat, { perData = false, incloureMotius = false, citaOmesa = null, totsElsTorns = false, revisio = 0 } = {}) {
  const [resposta, setResposta] = useState(null)

  useEffect(() => {
    if (!data) return
    const control = new AbortController()
    const peticio = { data, nombreDies, tornSeleccionat, perData, incloureMotius, citaOmesa, totsElsTorns, revisio }
    carregarJornades(data, nombreDies, tornSeleccionat, control.signal, peticio)
      .then((jornades) => {
        if (!control.signal.aborted) {
          setResposta({ ...peticio, resultat: jornades, error: false })
        }
      })
      .catch((error) => {
        if (control.signal.aborted) return
        console.error('Error carregant els horaris:', error)
        setResposta({ ...peticio, resultat: null, error: true })
      })
    return () => control.abort()
  }, [data, nombreDies, tornSeleccionat, perData, incloureMotius, citaOmesa, totsElsTorns, revisio])

  if (resposta && resposta.data === data && resposta.nombreDies === nombreDies &&
    resposta.tornSeleccionat === tornSeleccionat && resposta.incloureMotius === incloureMotius &&
    resposta.perData === perData && resposta.citaOmesa === citaOmesa &&
    resposta.totsElsTorns === totsElsTorns && resposta.revisio === revisio) {
    return resposta
  }
  return { resultat: null, error: false }
}
