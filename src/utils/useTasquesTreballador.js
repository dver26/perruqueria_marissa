import { useEffect, useState } from 'react'
import { carregarTasquesTreballador } from './tasquesTreballador.js'

export function useTasquesTreballador(idTreballador, habilitat) {
  const [resposta, setResposta] = useState(null)
  const [reintent, setReintent] = useState(0)
  const tasques = resposta && resposta.idTreballador === idTreballador && resposta.reintent === reintent ? resposta : null

  useEffect(() => {
    if (!habilitat) return
    const controller = new AbortController()
    carregarTasquesTreballador(idTreballador, controller.signal)
      .then(dades => { if (!controller.signal.aborted) setResposta({ ...dades, idTreballador, reintent }) })
      .catch(() => { if (!controller.signal.aborted) setResposta({ idTreballador, reintent, error: true }) })
    return () => controller.abort()
  }, [habilitat, idTreballador, reintent])

  return {
    tasques,
    canviarSeleccio: canvi => setResposta(prev => ({ ...prev, seleccionades: canvi(prev.seleccionades) })),
    reintentar: () => setReintent(prev => prev + 1)
  }
}
