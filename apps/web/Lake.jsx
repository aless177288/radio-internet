import React, {useLayoutEffect, useRef, useState} from 'react'
import {gsap} from 'gsap'
import landscape from './amanecer.svg?raw'

// This SVG is a static project asset from the approved redesign.
const artwork = { __html:landscape }

export default function Lake() {
  const scene = useRef(null)
  const motion = useRef(null)
  const pausePreference = useRef(false)
  const [paused, setPaused] = useState(false)

  useLayoutEffect(() => {
    const media = gsap.matchMedia()
    media.add('(prefers-reduced-motion: no-preference)', () => {
      const loop = gsap.timeline({
        paused: pausePreference.current,
        defaults: {repeat: -1, yoyo: true, ease: 'sine.inOut'}
      })
      motion.current = loop
      loop.to('.ripples', {x: 19, y: 2, opacity: .36, duration: 4.8}, 0)
        .to('.glints', {scaleX: .72, transformOrigin: 'center', opacity: .42, duration: 2.6}, 0)
        .to('.drift', {x: -33, duration: 15}, 0)
        .to('.boat', {y: 2, rotation: -2, transformOrigin: '50% 95%', duration: 2.9}, 0)
        .to('.wake', {scaleX: 1.25, opacity: .26, transformOrigin: 'center', duration: 3.1}, 0)

      scene.current.querySelectorAll('.bird').forEach((bird, i) => {
        const wing = bird.querySelector('use')
        loop.to(bird, {x: 72, duration: 14 + i}, 0)
          .to(bird, {y: i === 1 ? 12 : -14, duration: 5 + i}, 0)
          .to(wing, {scaleY: .42, transformOrigin: '50% 85%', duration: .8 + i * .1,
            repeatDelay: 1.6}, i * .4)
      })
      return () => { motion.current = null }
    }, scene)
    return () => media.revert()
  }, [])

  function toggle() {
    pausePreference.current = !paused
    motion.current?.paused(!paused)
    setPaused(!paused)
  }

  return <>
    <div ref={scene} className="radio-lake" aria-hidden="true" dangerouslySetInnerHTML={artwork}/>
    <button type="button" className="radio-lake-motion" onClick={toggle}
      aria-label={paused ? 'Reanudar animación del paisaje' : 'Pausar animación del paisaje'}>
      <span aria-hidden="true" className={paused ? 'play-icon' : 'pause-icon'}/>
    </button>
  </>
}
