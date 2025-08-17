import React, { useRef, useState } from 'react'
import Game from './Game.jsx'

export default function App(){
  const [running, setRunning] = useState(false)
  const [paused, setPaused] = useState(false)
  const gameRef = useRef()

  const start = () => { setRunning(true); setPaused(false) }
  const restart = () => { gameRef.current?.restart(); setRunning(true); setPaused(false) }
  const togglePause = () => { setPaused(p => !p) }

  return (
    <>
      <header className="header">
        <div className="brand">
          <img className="logo" src="/favicon.svg" alt="logo" />
          <h1>Subway Runners</h1>
        </div>
        <div className="controls">
          {!running ? <button className="btn" onClick={start}>Jogar</button> : null}
          {running ? <button className="btn secondary" onClick={restart}>Reiniciar</button> : null}
        </div>
      </header>

      <div id="canvas-wrap">
        <Game ref={gameRef} running={running} paused={paused} onGameOver={() => setRunning(false)} />
      </div>

      <div className="center-ui">
        {!running && (
          <div className="card">
            <div className="title">Corra, desvie, colecione!</div>
            <p className="subtitle">Use <kbd>←</kbd> <kbd>→</kbd> para trocar de pista, <kbd>↑</kbd> para pular e <kbd>↓</kbd> para deslizar.</p>
            <p className="touch-hint">No celular: deslize para os lados, para cima e para baixo.</p>
          </div>
        )}
      </div>

      {running && (
        <button className="btn pause" onClick={togglePause}>{paused ? 'Retomar' : 'Pausar'}</button>
      )}
    </>
  )
}
