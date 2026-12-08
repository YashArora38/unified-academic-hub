import { useCallback, useEffect, useState } from 'react'
import { Download, RefreshCw, ShieldCheck, Terminal } from 'lucide-react'
import apiClient from '../../api/client'

export default function SecurityAuditWorkspace({ courseId, courseCode, onNotify }) {
  const [telemetry, setTelemetry] = useState(null)
  const [severityFilter, setSeverityFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)

  const fetchAuditLogs = useCallback(async () => {
    setLoading(true)
    try {
      const { data } = await apiClient.get('/classes/audit-logs')
      setTelemetry(data)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchAuditLogs()
  }, [fetchAuditLogs])

  const handleExportCsv = async () => {
    if (!courseId) return
    setExporting(true)
    try {
      const response = await apiClient.get(`/classes/${courseId}/export-csv`, {
        responseType: 'blob',
      })
      const blob = new Blob([response.data], { type: 'text/csv;charset=utf-8;' })
      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${(courseCode || 'cohort').toLowerCase()}-holistic-report.csv`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      window.URL.revokeObjectURL(url)
      if (onNotify) onNotify('Sanitized CSV class report exported.')
      await fetchAuditLogs()
    } finally {
      setExporting(false)
    }
  }

  const posture = telemetry?.posture
  const events = (telemetry?.events || []).filter(
    (ev) => severityFilter === 'all' || ev.severity === severityFilter
  )

  return (
    <div className="space-y-5">
      {/* Header & 1-Click Export */}
      <div className="hub-surface flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-5 w-5" style={{ color: 'var(--success-text)' }} aria-hidden="true" />
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider">
              Institutional Security Posture &amp; Audit Telemetry
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              Live cryptographic session telemetry, rate-limit events, and sanitized CSV reporting
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={fetchAuditLogs}
            className="hub-muted flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Refresh Feed</span>
          </button>
          <button
            type="button"
            disabled={exporting || !courseId}
            onClick={handleExportCsv}
            className="hub-btn-primary flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold disabled:opacity-60"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{exporting ? 'Generating CSV...' : '1-Click Export Class Report (CSV)'}</span>
          </button>
        </div>
      </div>

      {/* Security Posture Controls Grid */}
      {posture && (
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Active Security Controls">
          {[
            { label: 'Cookie Transport', value: posture.cookie_policy },
            { label: 'Credential Hashing', value: posture.password_hashing },
            { label: 'JWT Verification', value: posture.jwt_algorithm },
            { label: 'Brute-Force Defense', value: posture.rate_limit_auth },
            { label: 'XSS / SQLi Sanitizer', value: posture.input_sanitizer },
            { label: 'CORS & Origin Guard', value: posture.cors_mode },
            { label: 'CSP & Frame Headers', value: posture.csp_policy },
            { label: 'Database Isolation', value: posture.rls_enforcement },
          ].map((ctrl) => (
            <div key={ctrl.label} className="hub-surface p-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--cyan-text)' }}>
                {ctrl.label}
              </p>
              <p className="font-mono-telemetry mt-1.5 text-[11px] leading-snug" style={{ color: 'var(--text-primary)' }}>
                {ctrl.value}
              </p>
            </div>
          ))}
        </section>
      )}

      {/* Chronological Audit Log Table */}
      <section className="hub-surface p-4 sm:p-5" aria-labelledby="audit-log-heading">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4" style={{ color: 'var(--cyan-text)' }} aria-hidden="true" />
            <h3 id="audit-log-heading" className="text-xs font-bold uppercase tracking-wider">
              Live Institutional Audit Trail ({events.length})
            </h3>
          </div>

          <div className="flex items-center gap-1.5">
            {['all', 'info', 'warning', 'critical'].map((sev) => (
              <button
                key={sev}
                type="button"
                onClick={() => setSeverityFilter(sev)}
                className="font-mono-telemetry rounded-[4px] px-2.5 py-1 text-[10px] font-bold uppercase"
                style={{
                  backgroundColor: severityFilter === sev ? 'var(--accent-bg)' : 'var(--bg-muted)',
                  color: severityFilter === sev ? 'var(--accent-text)' : 'var(--text-secondary)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                {sev}
              </button>
            ))}
          </div>
        </div>

        {loading && !telemetry ? (
          <p className="font-mono-telemetry py-6 text-center text-xs" style={{ color: 'var(--text-secondary)' }}>
            Loading audit stream...
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr
                  className="border-b text-[10px] font-bold uppercase tracking-wider"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <th className="px-3 py-2">Timestamp</th>
                  <th className="px-3 py-2">Severity</th>
                  <th className="px-3 py-2">Event</th>
                  <th className="px-3 py-2">Actor</th>
                  <th className="px-3 py-2">IP</th>
                  <th className="px-3 py-2">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                {events.map((ev) => {
                  const sevStyle = {
                    info: {
                      bg: 'var(--accent-soft-bg)',
                      text: 'var(--cyan-text)',
                      border: 'var(--accent-soft-border)',
                    },
                    warning: {
                      bg: 'var(--warning-bg)',
                      text: 'var(--warning-text)',
                      border: 'var(--warning-border)',
                    },
                    critical: {
                      bg: 'var(--danger-bg)',
                      text: 'var(--danger-text)',
                      border: 'var(--danger-border)',
                    },
                  }[ev.severity]

                  return (
                    <tr key={ev.id} className="hub-row-hover transition">
                      <td className="font-mono-telemetry whitespace-nowrap px-3 py-2 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                        {new Date(ev.created_at).toLocaleString('en-IN', {
                          month: 'short',
                          day: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                          hour12: false,
                        })}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className="font-mono-telemetry rounded-[4px] px-1.5 py-0.5 text-[10px] font-bold uppercase"
                          style={{
                            backgroundColor: sevStyle.bg,
                            color: sevStyle.text,
                            border: `1px solid ${sevStyle.border}`,
                          }}
                        >
                          {ev.severity}
                        </span>
                      </td>
                      <td className="font-mono-telemetry whitespace-nowrap px-3 py-2 text-[11px] font-bold">
                        {ev.event_type}
                      </td>
                      <td className="font-mono-telemetry px-3 py-2 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                        {ev.actor_email}
                      </td>
                      <td className="font-mono-telemetry px-3 py-2 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                        {ev.ip_address}
                      </td>
                      <td className="px-3 py-2 text-[11px]">
                        <span className="font-mono-telemetry mr-1.5 font-semibold" style={{ color: 'var(--accent-soft-text)' }}>
                          [{ev.resource}]
                        </span>
                        {ev.details}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
