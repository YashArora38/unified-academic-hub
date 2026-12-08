import { LayoutGroup, motion } from 'framer-motion'
import {
  Bot,
  CalendarDays,
  CheckSquare,
  FileCode2,
  HeartHandshake,
  LayoutGrid,
  LogOut,
  Mail,
  ShieldCheck,
  Users,
} from 'lucide-react'
import AcademicEmblem3D from '../common/AcademicEmblem3D'

export default function EnterpriseSidebar({
  activeWorkspace,
  onSelectWorkspace,
  studentCount,
  pendingReviewCount,
  atRiskCount,
  onLogout,
}) {
  const navItems = [
    { id: 'overview', label: 'Overview', Icon: LayoutGrid },
    { id: 'calendar', label: 'Calendar', Icon: CalendarDays },
    { id: 'roster', label: `Students (${studentCount ?? 0})`, Icon: Users },
    { id: 'quizzes', label: 'Quizzes & Handouts', Icon: CheckSquare },
    {
      id: 'assignments',
      label: 'Assignments',
      Icon: FileCode2,
      badge: pendingReviewCount > 0 ? pendingReviewCount : null,
    },
    { id: 'ai_tools', label: 'Astra AI & Web', Icon: Bot },
    {
      id: 'interventions',
      label: 'Care & Risk',
      Icon: HeartHandshake,
      badge: atRiskCount > 0 ? atRiskCount : null,
    },
    { id: 'comms', label: 'Messages & Mail', Icon: Mail },
    { id: 'security', label: 'Security & CSV', Icon: ShieldCheck },
  ]

  return (
    <motion.aside
      initial={{ opacity: 0, x: -14 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -18 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className="hub-rail flex w-full shrink-0 flex-col justify-between p-5 lg:sticky lg:top-6 lg:h-[calc(100vh-3rem)] lg:w-64 lg:overflow-y-auto"
      aria-label="Primary Sidebar Navigation"
    >
      <div>
        {/* 3D Academic Hub Crest */}
        <div
          className="mb-7 flex items-center gap-3 border-b pb-5"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <AcademicEmblem3D size={38} />
          <div>
            <p className="text-sm font-extrabold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              Unified Hub
            </p>
            <p className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
              Chitkara University • Inclusive Ed
            </p>
          </div>
        </div>

        {/* 5 Serene Navigation Items */}
        <LayoutGroup id="calm-sidebar-nav">
          <nav className="space-y-2" aria-label="Dashboard Workspaces">
            {navItems.map(({ id, label, Icon, badge }) => {
              const isActive = activeWorkspace === id
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectWorkspace(id)}
                  aria-current={isActive ? 'page' : undefined}
                  className="relative flex w-full items-center justify-between rounded-2xl px-4 py-3 text-left text-sm font-semibold transition-colors"
                  style={{
                    color: isActive ? 'var(--accent-soft-text)' : 'var(--text-secondary)',
                  }}
                >
                  {isActive && (
                    <motion.div
                      layoutId="calmNavPill"
                      transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                      className="absolute inset-0 rounded-2xl"
                      style={{
                        backgroundColor: 'var(--accent-soft-bg)',
                        border: '1px solid var(--accent-soft-border)',
                      }}
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-3">
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{label}</span>
                  </span>
                  {badge !== null && badge !== undefined && (
                    <span
                      className="relative z-10 rounded-full px-2 py-0.5 text-[11px] font-bold"
                      style={{
                        backgroundColor: isActive ? 'var(--accent-bg)' : 'var(--bg-muted)',
                        color: isActive ? 'var(--accent-text)' : 'var(--text-primary)',
                      }}
                    >
                      {badge}
                    </span>
                  )}
                </button>
              )
            })}
          </nav>
        </LayoutGroup>
      </div>

      {/* Soft-Blue Sign Out */}
      <div className="mt-6 border-t pt-5" style={{ borderColor: 'var(--border-subtle)' }}>
        <button
          type="button"
          onClick={onLogout}
          className="flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold transition hover:opacity-90"
          style={{
            backgroundColor: 'var(--accent-soft-bg)',
            color: 'var(--accent-soft-text)',
            border: '1px solid var(--accent-soft-border)',
          }}
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>Sign Out</span>
        </button>
      </div>
    </motion.aside>
  )
}
