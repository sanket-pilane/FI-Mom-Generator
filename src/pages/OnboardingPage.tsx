import { useState, useEffect } from 'react'
import { Player } from '@lottiefiles/react-lottie-player'
import { motion, AnimatePresence } from 'framer-motion'

// Import local lottie animations
import anime1 from '../lottie/anime1.json'
import anime2 from '../lottie/anime2.json'
import anime3 from '../lottie/anime3.json'

const SLIDES = [
  {
    id: 0,
    accentColor: '#0F766E', // rich teal
    headline: 'Never Miss a Word',
    subtext: 'Nova-3 AI listens, identifies every speaker, and transcribes every word in real time — even in noisy rooms.',
    tags: ['Live Transcription', 'Speaker Identity', '99% Accuracy'],
    lottieData: anime1
  },
  {
    id: 1,
    accentColor: '#6D28D9', // rich violet
    headline: 'Minutes Written Before You Leave',
    subtext: 'Meeting 360 auto-generates professional minutes of meeting — structured, formatted, and ready to share before the call even ends.',
    tags: ['Auto MOM', 'Action Items', 'Decision Log'],
    lottieData: anime2
  },
  {
    id: 2,
    accentColor: '#B45309', // rich amber-gold
    headline: 'Gaps Caught. Goals Aligned.',
    subtext: 'Our BA Intelligence engine detects requirement gaps and misalignments in real time as your team speaks — no post-meeting analysis needed.',
    tags: ['BA Intelligence', 'Requirement Gaps', 'Sprint Ready'],
    lottieData: anime3
  }
]

export default function OnboardingPage({ onComplete }: { onComplete: () => void }) {
  const [currentIdx, setCurrentIdx] = useState(0)
  const [direction, setDirection] = useState<'next' | 'prev'>('next')
  const [isFirstLoad, setIsFirstLoad] = useState(true)

  useEffect(() => {
    const timer = setTimeout(() => setIsFirstLoad(false), 800)
    return () => clearTimeout(timer)
  }, [])

  const slide = SLIDES[currentIdx]

  const handleNext = () => {
    if (currentIdx < SLIDES.length - 1) {
      setDirection('next')
      setCurrentIdx(currentIdx + 1)
    } else {
      onComplete()
    }
  }

  const handleSkip = () => {
    onComplete()
  }

  return (
    <div className="font-sans-humanist min-h-screen w-screen flex items-center justify-center relative overflow-hidden bg-[#F4F5F7] select-none text-slate-900">
      
      {/* ── Editorial Font Stylesheet ── */}
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@200;300;400;500;600;700;800&family=Bebas+Neue&display=swap');
        
        @font-face {
          font-family: 'Clash Display';
          src: local('Clash Display'), local('Bebas Neue'), sans-serif;
        }

        .font-display-clash {
          font-family: 'Clash Display', 'Bebas Neue', sans-serif;
          letter-spacing: 0.05em;
        }

        .font-sans-humanist {
          font-family: 'Plus Jakarta Sans', sans-serif;
        }

        @keyframes meshGradPulse {
          0% { transform: scale(1) translate(0px, 0px); opacity: 0.55; }
          50% { transform: scale(1.06) translate(6px, -6px); opacity: 0.8; }
          100% { transform: scale(1) translate(0px, 0px); opacity: 0.55; }
        }
      `}</style>

      {/* ── Background Mesh Gradient ── */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none z-0">
        <div className="absolute inset-0 bg-[#F4F5F7]" />
        <div className="absolute inset-0 opacity-[0.6] animate-[meshGradPulse_10s_ease-in-out_infinite_alternate]"
             style={{
               background: 'radial-gradient(circle at 20% 30%, rgba(15, 118, 110, 0.06) 0%, transparent 50%), radial-gradient(circle at 80% 70%, rgba(109, 40, 217, 0.06) 0%, transparent 50%)'
             }} 
        />
        <div className="absolute inset-0 opacity-[0.4] animate-[meshGradPulse_8s_ease-in-out_infinite_alternate_reverse]"
             style={{
               background: 'radial-gradient(circle at 75% 25%, rgba(109, 40, 217, 0.05) 0%, transparent 60%), radial-gradient(circle at 25% 75%, rgba(180, 83, 9, 0.04) 0%, transparent 60%)'
             }} 
        />
      </div>

      {/* ── Card Container ── */}
      <div className="relative z-10 w-full max-w-[520px] mx-4 py-8 flex flex-col min-h-[640px] justify-between">
        
        {/* Slide content area */}
        <div className="flex-1 flex flex-col justify-center">
          <AnimatePresence mode="wait">
            <motion.div
              key={currentIdx}
              initial={isFirstLoad ? { opacity: 0 } : { opacity: 0, x: direction === 'next' ? 60 : -60 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: direction === 'next' ? -60 : 60 }}
              transition={{ duration: 0.35, ease: 'easeInOut' }}
              className="flex flex-col items-center text-center"
            >
              {/* Lottie Animation Container (Top 55% approx) */}
              <motion.div 
                initial={isFirstLoad ? { opacity: 0, y: -20 } : {}}
                animate={isFirstLoad ? { opacity: 1, y: 0 } : {}}
                transition={{ duration: 0.5, ease: 'easeOut' }}
                className="relative w-[300px] h-[300px] flex items-center justify-center mb-6"
              >
                {/* Soft Radial Glow */}
                <div 
                  className="absolute w-[220px] h-[220px] rounded-full blur-[55px] opacity-[0.14] transition-all duration-500" 
                  style={{ backgroundColor: slide.accentColor }}
                />
                
                {/* Lottie Player */}
                <Player
                  autoplay
                  loop
                  src={slide.lottieData}
                  style={{ height: '300px', width: '300px', zIndex: 10, filter: `drop-shadow(0 0 15px ${slide.accentColor}18)` }}
                />
              </motion.div>

              {/* Feature tags */}
              <motion.div
                initial={isFirstLoad ? { opacity: 0, y: 15 } : {}}
                animate={isFirstLoad ? { opacity: 1, y: 0 } : {}}
                transition={{ duration: 0.5, ease: 'easeOut', delay: 0.1 }}
                className="flex flex-wrap justify-center gap-1.5 mb-5"
              >
                {slide.tags.map((tag, idx) => (
                  <span 
                    key={idx}
                    className="px-3 py-1 text-[9px] font-bold tracking-widest uppercase rounded-full border border-slate-200 bg-white/70 text-slate-500 backdrop-blur-md transition-all duration-350 hover:border-slate-300 hover:text-slate-800 hover:bg-white/95"
                  >
                    {tag}
                  </span>
                ))}
              </motion.div>

              {/* Headline */}
              <motion.h2
                initial={isFirstLoad ? { opacity: 0, y: 20 } : {}}
                animate={isFirstLoad ? { opacity: 1, y: 0 } : {}}
                transition={{ duration: 0.5, ease: 'easeOut', delay: 0.15 }}
                className="text-3xl sm:text-[2.2rem] font-display-clash font-extrabold tracking-wide uppercase text-slate-900 leading-tight mb-4 select-none px-4"
              >
                {slide.headline}
              </motion.h2>

              {/* Subtext */}
              <motion.p
                initial={isFirstLoad ? { opacity: 0, y: 20 } : {}}
                animate={isFirstLoad ? { opacity: 1, y: 0 } : {}}
                transition={{ duration: 0.5, ease: 'easeOut', delay: 0.22 }}
                className="text-[0.95rem] leading-relaxed text-slate-500 font-sans-humanist font-normal max-w-[440px] px-4"
              >
                {slide.subtext}
              </motion.p>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* ── Navigation and Progress Controls ── */}
        <motion.div
          initial={isFirstLoad ? { opacity: 0, y: 15 } : {}}
          animate={isFirstLoad ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.5, ease: 'easeOut', delay: 0.3 }}
          className="flex items-center justify-between mt-10 px-4 w-full"
        >
          {/* Progress dots */}
          <div className="flex items-center gap-2">
            {SLIDES.map((_, idx) => {
              const isActive = idx === currentIdx
              return (
                <motion.div
                  key={idx}
                  layout
                  className="h-2 rounded-full cursor-pointer"
                  style={{
                    width: isActive ? 40 : 8,
                    backgroundColor: isActive ? slide.accentColor : 'rgba(15, 23, 42, 0.15)'
                  }}
                  onClick={() => {
                    setDirection(idx > currentIdx ? 'next' : 'prev')
                    setCurrentIdx(idx)
                  }}
                  transition={{
                    type: 'spring',
                    stiffness: 300,
                    damping: 25
                  }}
                />
              )
            })}
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={handleSkip}
              className="text-xs font-bold tracking-widest uppercase text-slate-400 hover:text-slate-700 transition-colors py-2 px-1 cursor-pointer"
            >
              Skip
            </button>
            <button
              type="button"
              onClick={handleNext}
              className="px-6 py-2.5 rounded-full text-xs font-bold tracking-widest uppercase text-white transition-all duration-300 hover:brightness-105 active:scale-95 cursor-pointer shadow-md"
              style={{
                backgroundColor: slide.accentColor,
                boxShadow: `0 4px 14px ${slide.accentColor}25`
              }}
            >
              {currentIdx === SLIDES.length - 1 ? 'Get Started' : 'Next'}
            </button>
          </div>
        </motion.div>
      </div>

      {/* Hidden preloading to cache assets */}
      <div style={{ display: 'none' }}>
        {SLIDES.map(s => (
          <Player key={s.id} src={s.lottieData} />
        ))}
      </div>
    </div>
  )
}
