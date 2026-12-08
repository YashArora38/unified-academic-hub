import { motion } from 'framer-motion'
import AcademicEmblem3D from './AcademicEmblem3D'

export default function DashboardSplash({ message = 'Preparing your dashboard...' }) {
  return (
    <motion.div
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] } }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center px-6"
      style={{ backgroundColor: 'var(--bg-canvas)' }}
      role="status"
      aria-live="polite"
    >
      <div className="relative flex flex-col items-center">
        {/* Soft Breathing Ambient Halo */}
        <motion.div
          aria-hidden="true"
          animate={{ scale: [0.92, 1.12, 0.92], opacity: [0.45, 0.75, 0.45] }}
          transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute -top-6 h-40 w-40 rounded-full blur-3xl"
          style={{
            background:
              'radial-gradient(circle, rgba(75,137,220,0.38) 0%, rgba(56,189,248,0.2) 55%, transparent 78%)',
          }}
        />

        {/* 3D Perspective Container */}
        <div style={{ perspective: '900px' }}>
          <motion.div
            animate={{
              rotateY: [0, 360],
              rotateX: [6, -6, 6],
              y: [0, -6, 0],
            }}
            transition={{
              rotateY: { duration: 3.2, repeat: Infinity, ease: 'linear' },
              rotateX: { duration: 2.6, repeat: Infinity, ease: 'easeInOut' },
              y: { duration: 2.6, repeat: Infinity, ease: 'easeInOut' },
            }}
            style={{ transformStyle: 'preserve-3d' }}
            className="relative flex items-center justify-center"
          >
            <AcademicEmblem3D size={88} />
          </motion.div>
        </div>

        <motion.p
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.12, duration: 0.4 }}
          className="mt-7 text-base font-bold tracking-tight"
          style={{ color: 'var(--text-primary)' }}
        >
          {message}
        </motion.p>
        <p className="mt-1 text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
          Chitkara University • Inclusive Ed
        </p>

        {/* Subtle Animated Progress Pill */}
        <div
          className="mt-3.5 h-1.5 w-44 overflow-hidden rounded-full"
          style={{ backgroundColor: 'var(--accent-soft-bg)' }}
        >
          <motion.div
            initial={{ x: '-100%' }}
            animate={{ x: '220%' }}
            transition={{ duration: 1.25, repeat: Infinity, ease: [0.22, 1, 0.36, 1] }}
            className="h-full w-1/2 rounded-full"
            style={{
              background: 'linear-gradient(90deg, transparent, #4B89DC, #38BDF8, transparent)',
            }}
          />
        </div>
      </div>
    </motion.div>
  )
}
