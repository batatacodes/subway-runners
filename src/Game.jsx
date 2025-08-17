import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import * as THREE from 'three'

// Helper AABB collision
function intersects(a, b){
  return (a.min.x <= b.max.x && a.max.x >= b.min.x) &&
         (a.min.y <= b.max.y && a.max.y >= b.min.y) &&
         (a.min.z <= b.max.z && a.max.z >= b.min.z)
}

const LANES = [-2.2, 0, 2.2]
const PLAYER_BASE_H = 1.2
const PLAYER_SLIDE_H = 0.7

const Game = forwardRef(function Game({ running, paused, onGameOver }, ref){
  const mountRef = useRef()
  const [score, setScore] = useState(0)
  const [coins, setCoins] = useState(0)
  const [speed, setSpeed] = useState(10)

  // internal state refs
  const state = useRef({
    started: false,
    gameOver: false,
    laneIndex: 1,
    targetX: 0,
    vy: 0,
    y: PLAYER_BASE_H/2,
    slideUntil: 0,
    worldZ: 0,
    speed: 10,
    time: 0
  })

  // three objects
  const three = useRef({
    renderer: null, scene: null, camera: null,
    player: null, ground: [], obstacles: [], coins: [],
    lastSpawnZ: 0
  })

  useImperativeHandle(ref, () => ({
    restart(){
      cleanup()
      init()
      state.current.started = true
      state.current.gameOver = false
    }
  }))

  useEffect(() => {
    init()
    return () => cleanup()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    state.current.started = running
  }, [running])

  // Pause
  useEffect(() => {
    if (!paused) lastTimeRef.current = performance.now()
  }, [paused])

  const lastTimeRef = useRef(performance.now())

  function init(){
    const w = mountRef.current.clientWidth
    const h = mountRef.current.clientHeight

    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setSize(w, h)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setClearColor(0x06121a, 1)
    mountRef.current.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(60, w/h, 0.1, 100)
    camera.position.set(0, 2.5, 6)
    camera.lookAt(0, 1, 0)

    // Lighting
    const hemi = new THREE.HemisphereLight(0xffffff, 0x222244, 0.8)
    scene.add(hemi)
    const dir = new THREE.DirectionalLight(0xffffff, 0.8)
    dir.position.set(2, 5, 3)
    scene.add(dir)

    // Fog for depth
    scene.fog = new THREE.Fog(0x06121a, 10, 50)

    // Player
    const playerGeo = new THREE.BoxGeometry(1, PLAYER_BASE_H, 1)
    const playerMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, metalness:.1, roughness:.6 })
    const player = new THREE.Mesh(playerGeo, playerMat)
    player.position.set(0, PLAYER_BASE_H/2, 0)
    scene.add(player)

    // Ground segments moving backward
    const groundMat = new THREE.MeshStandardMaterial({ color: 0x0b2236, metalness:.05, roughness:.9 })
    const g = []
    for (let i=0;i<10;i++){
      const gg = new THREE.BoxGeometry(10, .2, 10)
      const gm = new THREE.Mesh(gg, groundMat)
      gm.position.set(0, -0.1, -i*10)
      scene.add(gm)
      g.push(gm)
    }

    // Walls (left/right)
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x12314a, roughness: .9 })
    const left = new THREE.Mesh(new THREE.BoxGeometry(1, 4, 100), wallMat)
    left.position.set(-3.8, 2, -40)
    const right = new THREE.Mesh(new THREE.BoxGeometry(1, 4, 100), wallMat)
    right.position.set(3.8, 2, -40)
    scene.add(left, right)

    three.current = { renderer, scene, camera, player, ground: g, obstacles: [], coins: [], lastSpawnZ: -20 }
    addListeners()
    lastTimeRef.current = performance.now()
    requestAnimationFrame(loop)
  }

  function cleanup(){
    removeListeners()
    const r = three.current.renderer
    if (r && r.domElement && r.domElement.parentNode) r.domElement.parentNode.removeChild(r.domElement)
    // dispose
    const { scene, renderer } = three.current
    if (scene){
      scene.traverse(obj => {
        if (obj.geometry) obj.geometry.dispose?.()
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose?.())
          else obj.material.dispose?.()
        }
      })
    }
    renderer?.dispose?.()
    three.current = {}
    setScore(0); setCoins(0); setSpeed(10)
    state.current = { started:false, gameOver:false, laneIndex:1, targetX:0, vy:0, y:PLAYER_BASE_H/2, slideUntil:0, worldZ:0, speed:10, time:0 }
  }

  function addListeners(){
    window.addEventListener('resize', onResize)
    window.addEventListener('keydown', onKey)
    // touch swipe
    let startX=0,startY=0, active=false
    const onTouchStart = (e)=>{ active=true; const t=e.touches[0]; startX=t.clientX; startY=t.clientY }
    const onTouchEnd = (e)=>{
      if(!active) return
      active=false
      const t = e.changedTouches[0]
      const dx = t.clientX - startX
      const dy = t.clientY - startY
      if(Math.abs(dx)>Math.abs(dy)){
        if(dx>30) goRight(); else if(dx<-30) goLeft()
      }else{
        if(dy<-30) jump(); else if(dy>30) slide()
      }
    }
    window.addEventListener('touchstart', onTouchStart, {passive:true})
    window.addEventListener('touchend', onTouchEnd, {passive:true})
    // store to remove
    three.current._touch = { onTouchStart, onTouchEnd }
  }
  function removeListeners(){
    window.removeEventListener('resize', onResize)
    window.removeEventListener('keydown', onKey)
    if (three.current._touch){
      window.removeEventListener('touchstart', three.current._touch.onTouchStart)
      window.removeEventListener('touchend', three.current._touch.onTouchEnd)
    }
  }

  function onResize(){
    const { renderer, camera } = three.current
    const w = mountRef.current.clientWidth
    const h = mountRef.current.clientHeight
    renderer.setSize(w, h)
    camera.aspect = w/h
    camera.updateProjectionMatrix()
  }

  function onKey(e){
    if (e.key === 'ArrowLeft' || e.key === 'a') goLeft()
    if (e.key === 'ArrowRight' || e.key === 'd') goRight()
    if (e.key === 'ArrowUp' || e.key === 'w' || e.code === 'Space') jump()
    if (e.key === 'ArrowDown' || e.key === 's') slide()
  }

  function goLeft(){ state.current.laneIndex = Math.max(0, state.current.laneIndex - 1); state.current.targetX = LANES[state.current.laneIndex] }
  function goRight(){ state.current.laneIndex = Math.min(2, state.current.laneIndex + 1); state.current.targetX = LANES[state.current.laneIndex] }
  function jump(){
    if (state.current.y <= PLAYER_BASE_H/2 + 0.01){ // on ground
      state.current.vy = 9
    }
  }
  function slide(){
    state.current.slideUntil = state.current.time + 0.6
  }

  function spawnRow(zBase){
    const { scene, obstacles, coins } = three.current
    // possible lanes for obstacle (0-2), ensure at least one lane free
    const lanes = [0,1,2]
    const blocked = Math.random()<0.8 ? lanes.splice(Math.floor(Math.random()*lanes.length),1)[0] : -1 // leave one free more often
    for (let i=0;i<3;i++){
      const laneX = LANES[i]
      // obstacle?
      if (i !== blocked && Math.random() < 0.6){
        const h = 1 + Math.random()*1.2
        const w = 1
        const d = 1
        const geo = new THREE.BoxGeometry(w,h,d)
        const mat = new THREE.MeshStandardMaterial({ color: 0x3b82f6, metalness:.1, roughness:.6 })
        const mesh = new THREE.Mesh(geo, mat)
        mesh.position.set(laneX, h/2, zBase)
        mesh.userData.kind = 'obstacle'
        scene.add(mesh)
        obstacles.push(mesh)
      } else {
        // maybe coin
        if (Math.random() < 0.7){
          const geo = new THREE.TorusGeometry(0.3, 0.12, 10, 20)
          const mat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness:.3, roughness:.4, emissive: 0x5b3b00, emissiveIntensity: .4 })
          const coin = new THREE.Mesh(geo, mat)
          coin.rotation.x = Math.PI/2
          coin.position.set(laneX, 0.8 + Math.random()*0.6, zBase)
          coin.userData.kind = 'coin'
          scene.add(coin)
          coins.push(coin)
        }
      }
    }
  }

  function loop(now){
    const { renderer, scene, camera, player, ground, obstacles, coins } = three.current
    if (!renderer) return

    const dtRaw = (now - lastTimeRef.current) / 1000
    lastTimeRef.current = now
    const dt = Math.min(0.05, dtRaw) // clamp

    const st = state.current
    st.time += dt

    if (st.started && !paused && !st.gameOver){
      // speed ramps
      st.speed += dt * 0.5 * (1 + Math.min(1, st.time/60))
      setSpeed(Math.round(st.speed*10)/10)

      // move world backward
      const dz = st.speed * dt
      st.worldZ += dz
      ground.forEach((seg, i) => {
        seg.position.z += dz
        if (seg.position.z > 5){
          seg.position.z -= 100
        }
      })

      // player x smoothing
      player.position.x += (st.targetX - player.position.x) * Math.min(1, dt*10)

      // gravity
      st.vy -= 20*dt
      st.y += st.vy*dt
      const baseH = (st.slideUntil > st.time) ? PLAYER_SLIDE_H : PLAYER_BASE_H
      const halfH = baseH/2
      if (st.y < halfH){ st.y = halfH; st.vy = 0 }
      // update player size for slide
      player.scale.y = baseH/PLAYER_BASE_H
      player.position.y = st.y

      // spawn rows
      if (three.current.lastSpawnZ > -st.worldZ + 0){
        three.current.lastSpawnZ = -st.worldZ - 10
      }
      while (three.current.lastSpawnZ > -st.worldZ - 80){
        spawnRow( three.current.lastSpawnZ )
        three.current.lastSpawnZ -= 6
      }

      // move objects
      for (let i=obstacles.length-1;i>=0;i--){
        const o = obstacles[i]
        o.position.z += dz
        if (o.position.z > 6){ scene.remove(o); obstacles.splice(i,1) }
      }
      for (let i=coins.length-1;i>=0;i--){
        const c = coins[i]
        c.position.z += dz
        c.rotation.y += dt*6
        if (c.position.z > 6){ scene.remove(c); coins.splice(i,1) }
      }

      // collisions
      const pbox = new THREE.Box3().setFromObject(player)
      for (let i=0;i<obstacles.length;i++){
        const obox = new THREE.Box3().setFromObject(obstacles[i])
        if (intersects(pbox, obox)){
          st.gameOver = true
          onGameOver?.()
        }
      }
      for (let i=coins.length-1;i>=0;i--){
        const cbox = new THREE.Box3().setFromObject(coins[i])
        if (intersects(pbox, cbox)){
          scene.remove(coins[i])
          coins.splice(i,1)
          setCoins(v => v+1)
        }
      }

      // score
      setScore(s => s + Math.floor(st.speed * 2 * dt))
    }

    renderer.render(scene, camera)
    requestAnimationFrame(loop)
  }

  return (
    <>
      <div ref={mountRef} style={{width:'100%', height:'100%'}} />
      <div className="hud">
        <div className="badge">🏁 Pontos: {score}</div>
        <div className="badge">🪙 Moedas: {coins}</div>
        <div className="badge">⚡ Velocidade: {Math.round(speed)}</div>
      </div>
    </>
  )
})

export default Game
