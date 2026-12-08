import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import apiClient from '../api/client'
import { useAuth } from '../context/AuthContext'
import { useAnimatedFavicon } from '../hooks/useAnimatedFavicon'
import { localDateKey } from '../localDate'
import DashboardSplash from '../components/common/DashboardSplash'
import EnterpriseSidebar from '../components/layout/EnterpriseSidebar'
import TopNav from '../components/layout/TopNav'
import ExecutiveCockpit from '../components/dashboard/ExecutiveCockpit'
import CalendarWorkspace from '../components/dashboard/CalendarWorkspace'
import ClassRosterAttendance from '../components/dashboard/ClassRosterAttendance'
import QuizInspectorWorkspace from '../components/dashboard/QuizInspectorWorkspace'
import AssignmentReviewPortal from '../components/dashboard/AssignmentReviewPortal'
import CommsMailWorkspace from '../components/dashboard/CommsMailWorkspace'
import AiToolsWorkspace from '../components/dashboard/AiToolsWorkspace'
import HolisticInterventionPanel from '../components/dashboard/HolisticInterventionPanel'
import SecurityAuditWorkspace from '../components/dashboard/SecurityAuditWorkspace'
import TestCreatorModal from '../components/dashboard/TestCreatorModal'

const APPLE_EASE = [0.22, 1, 0.36, 1]

export default function TeacherDashboardPage() {
  const { user, logout } = useAuth()
  const [courses, setCourses] = useState([])
  const [selectedCourseId, setSelectedCourseId] = useState('')
  const [activeWorkspace, setActiveWorkspace] = useState('overview')
  const [rosterFilterPreset, setRosterFilterPreset] = useState('all')
  const [alertStudent, setAlertStudent] = useState(null)
  const [calendarAssessmentId, setCalendarAssessmentId] = useState('')
  const [zenFocus, setZenFocus] = useState(false)
  const [sessionDate, setSessionDate] = useState(() => localDateKey())
  const [overview, setOverview] = useState(null)
  const [assessments, setAssessments] = useState([])
  const [loading, setLoading] = useState(true)
  const [savingAttendance, setSavingAttendance] = useState(false)
  const [showTestModal, setShowTestModal] = useState(false)
  const [statusNotice, setStatusNotice] = useState('')
  const [workspaceError, setWorkspaceError] = useState('')
  const workspaceRequest = useRef(0)
  const activeQuery = useRef(null)

  // 1.6s calm 3D rotating logo splash on authenticated dashboard entry
  const [showSplash, setShowSplash] = useState(true)
  const [aiBusy, setAiBusy] = useState(false)

  useAnimatedFavicon(showSplash || aiBusy)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setShowSplash(false)
    }, 1600)
    return () => window.clearTimeout(timer)
  }, [])

  const announce = useCallback((msg) => {
    setStatusNotice(msg)
    window.setTimeout(() => {
      setStatusNotice((curr) => (curr === msg ? '' : curr))
    }, 3500)
  }, [])

  useEffect(() => {
    let mounted = true
    apiClient
      .get('/classes')
      .then(({ data }) => {
        if (!mounted) return
        setCourses(data)
        const defaultCourse = data.find((c) => c.code === 'CS201') || data[0]
        if (defaultCourse) {
          setSelectedCourseId(defaultCourse.id)
        } else {
          setLoading(false)
        }
      })
      .catch(() => {
        if (mounted) {
          setWorkspaceError('Could not load your courses. Refresh the page to try again.')
          setLoading(false)
        }
      })
    return () => {
      mounted = false
    }
  }, [])

  const loadCourseWorkspace = useCallback(async (courseId, dateStr) => {
    if (activeQuery.current?.courseId !== courseId || activeQuery.current?.dateStr !== dateStr) return
    const request = ++workspaceRequest.current
    setLoading(true)
    setWorkspaceError('')
    try {
      const [overviewRes, assessmentsRes] = await Promise.all([
        apiClient.get(`/classes/${courseId}/overview`, {
          params: { session_date: dateStr },
        }),
        apiClient.get(`/assessments/course/${courseId}`),
      ])
      if (request !== workspaceRequest.current) return
      setOverview(overviewRes.data)
      setAssessments(assessmentsRes.data)
      if (overviewRes.data?.course) {
        setCourses((prev) =>
          prev.map((c) =>
            c.id === overviewRes.data.course.id
              ? { ...c, student_count: overviewRes.data.course.student_count }
              : c
          )
        )
      }
    } catch {
      if (request === workspaceRequest.current) {
        setWorkspaceError('Could not load course data. Try again.')
      }
    } finally {
      if (request === workspaceRequest.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (selectedCourseId) {
      activeQuery.current = { courseId: selectedCourseId, dateStr: sessionDate }
      loadCourseWorkspace(selectedCourseId, sessionDate)
    }
    return () => {
      activeQuery.current = null
      workspaceRequest.current += 1
    }
  }, [selectedCourseId, sessionDate, loadCourseWorkspace])

  const handleMarkSingle = async (studentId, status) => {
    if (!selectedCourseId) return
    setSavingAttendance(true)
    try {
      await apiClient.post(`/attendance/${selectedCourseId}/mark`, {
        session_date: sessionDate,
        marks: [{ student_id: studentId, status }],
      })
      await loadCourseWorkspace(selectedCourseId, sessionDate)
      announce(`Attendance saved (${status}).`)
    } catch {
      setWorkspaceError('Could not save attendance. Try again.')
    } finally {
      setSavingAttendance(false)
    }
  }

  const handleMarkAllPresent = async (studentIds) => {
    const ids =
      studentIds && studentIds.length > 0
        ? studentIds
        : (overview?.students || []).map((s) => s.id)
    if (!selectedCourseId || ids.length === 0) return
    setSavingAttendance(true)
    try {
      await apiClient.post(`/attendance/${selectedCourseId}/mark`, {
        session_date: sessionDate,
        marks: ids.map((id) => ({ student_id: id, status: 'present' })),
      })
      await loadCourseWorkspace(selectedCourseId, sessionDate)
      announce(`Marked ${ids.length} learner(s) present for ${sessionDate}.`)
    } catch {
      setWorkspaceError('Could not save attendance. Try again.')
    } finally {
      setSavingAttendance(false)
    }
  }

  const handleCreateAssessment = async (payload) => {
    await apiClient.post('/assessments', payload)
    await loadCourseWorkspace(selectedCourseId, sessionDate)
    announce(`Published '${payload.title}'.`)
  }

  const handleDeleteAssessment = async (assessmentId, title) => {
    await apiClient.delete(`/assessments/${assessmentId}`)
    await loadCourseWorkspace(selectedCourseId, sessionDate)
    announce(`Deleted '${title}'.`)
  }

  const handleEnrollStudent = async (studentPayload) => {
    if (!selectedCourseId) return
    await apiClient.post(`/classes/${selectedCourseId}/students`, studentPayload)
    await loadCourseWorkspace(selectedCourseId, sessionDate)
    announce(`Enrolled ${studentPayload.full_name} (${studentPayload.roll_number}).`)
  }

  const handleCreateIntervention = async (payload) => {
    if (!selectedCourseId) return
    await apiClient.post(`/classes/${selectedCourseId}/interventions`, payload)
    await loadCourseWorkspace(selectedCourseId, sessionDate)
    announce('Support intervention logged.')
  }

  const handleEvaluateSubmission = async (
    assessmentId,
    studentId,
    score,
    feedback,
    rubricScores = {}
  ) => {
    await apiClient.post(`/assessments/${assessmentId}/evaluate`, {
      student_id: studentId,
      score,
      feedback,
      rubric_scores: rubricScores,
    })
    await loadCourseWorkspace(selectedCourseId, sessionDate)
    announce('Evaluation saved and student progress updated.')
  }

  const handleRecordSubmission = async (assessmentId, studentId, submittedText) => {
    await apiClient.put(`/assessments/${assessmentId}/submissions/${studentId}`, {
      submitted_text: submittedText,
    })
    await loadCourseWorkspace(selectedCourseId, sessionDate)
    announce('Assignment submission recorded.')
  }

  const pendingReviewCount = useMemo(() => {
    return assessments
      .filter((a) => a.assessment_type === 'assignment')
      .reduce(
        (count, a) =>
          count + a.submissions.filter((sub) => sub.status === 'submitted').length,
        0
      )
  }, [assessments])

  const atRiskStudents = useMemo(
    () => (overview?.students || []).filter((s) => s.risk_level !== 'on_track'),
    [overview]
  )

  const activeCourse = overview?.course || courses.find((c) => c.id === selectedCourseId) || null

  const openRosterWithFilter = (preset = 'all', student = null) => {
    setRosterFilterPreset(preset)
    setAlertStudent(student ? { ...student } : null)
    setActiveWorkspace('roster')
  }

  return (
    <>
      <AnimatePresence>
        {showSplash && <DashboardSplash message="Preparing your dashboard..." />}
      </AnimatePresence>

      <div className="mx-auto flex min-h-screen max-w-[1560px] flex-col gap-7 p-5 sm:p-7 lg:flex-row">
        <AnimatePresence>
          {!zenFocus && (
            <EnterpriseSidebar
              activeWorkspace={activeWorkspace}
              onSelectWorkspace={(ws) => {
                setRosterFilterPreset('all')
                setAlertStudent(null)
                setCalendarAssessmentId('')
                setActiveWorkspace(ws)
              }}
              studentCount={overview?.students?.length ?? activeCourse?.student_count ?? 0}
              pendingReviewCount={pendingReviewCount}
              atRiskCount={atRiskStudents.length}
              onLogout={logout}
            />
          )}
        </AnimatePresence>

        <div className="flex min-w-0 flex-1 flex-col gap-7 pb-24">
          <TopNav
            user={user}
            courses={courses}
            selectedCourseId={selectedCourseId}
            onSelectCourse={(courseId) => {
              if (courseId === selectedCourseId) return
              activeQuery.current = null
              workspaceRequest.current += 1
              setLoading(true)
              setOverview(null)
              setAssessments([])
              setAlertStudent(null)
              setCalendarAssessmentId('')
              setSelectedCourseId(courseId)
            }}
            isSyncing={loading && Boolean(overview)}
            zenFocus={zenFocus}
            onToggleZenFocus={() => setZenFocus((prev) => !prev)}
            atRiskStudents={atRiskStudents}
            onSelectPriorityStudent={(student) => openRosterWithFilter('support', student)}
            onOpenCreateModal={() => setShowTestModal(true)}
          />

          <AnimatePresence>
            {statusNotice && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.22, ease: APPLE_EASE }}
                role="status"
                aria-live="polite"
                className="rounded-2xl px-4 py-3 text-xs font-bold shadow-sm"
                style={{
                  backgroundColor: 'var(--success-bg)',
                  border: '1px solid var(--success-border)',
                  color: 'var(--success-text)',
                }}
              >
                {statusNotice}
              </motion.div>
            )}
          </AnimatePresence>

          <main className="flex-1">
            {workspaceError && (
              <div role="alert" className="hub-surface mb-4 p-4 text-sm">
                {workspaceError}{' '}
                <button type="button" className="underline" onClick={() => {
                  if (selectedCourseId) loadCourseWorkspace(selectedCourseId, sessionDate)
                  else window.location.reload()
                }}>Reload course data</button>
              </div>
            )}
            {loading && !overview ? (
              <div className="hub-surface p-12 text-center text-sm font-bold" style={{ color: 'var(--text-secondary)' }}>
                Loading your classroom workspace...
              </div>
            ) : (
              <AnimatePresence mode="wait">
                <motion.div
                  key={`${selectedCourseId}-${activeWorkspace}`}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.26, ease: APPLE_EASE }}
                >
                  {activeWorkspace === 'overview' && (
                    <ExecutiveCockpit
                      courses={courses}
                      selectedCourseId={selectedCourseId}
                      overview={overview}
                      assessments={assessments}
                      sessionDate={sessionDate}
                      onChangeSessionDate={setSessionDate}
                      onMarkAllPresent={handleMarkAllPresent}
                      savingAttendance={savingAttendance}
                      onOpenRoster={() => openRosterWithFilter('all')}
                      onOpenSupportRoster={() => openRosterWithFilter('support')}
                    />
                  )}

                  {activeWorkspace === 'roster' && (
                    <ClassRosterAttendance
                      courseId={selectedCourseId}
                      students={overview?.students || []}
                      sessionDate={sessionDate}
                      onChangeDate={setSessionDate}
                      onMarkSingle={handleMarkSingle}
                      onMarkAllPresent={handleMarkAllPresent}
                      onEnrollStudent={handleEnrollStudent}
                      savingAttendance={savingAttendance}
                      initialRiskFilter={rosterFilterPreset}
                      alertStudent={alertStudent}
                      onNotify={announce}
                    />
                  )}

                  {activeWorkspace === 'calendar' && (
                    <CalendarWorkspace
                      courses={courses}
                      assessments={assessments}
                      onNavigateWorkspace={(workspace, assessmentId) => {
                        setCalendarAssessmentId(assessmentId)
                        setActiveWorkspace(workspace)
                      }}
                    />
                  )}

                  {activeWorkspace === 'quizzes' && (
                    <QuizInspectorWorkspace
                      courseId={selectedCourseId}
                      courseCode={activeCourse?.code}
                      assessments={assessments}
                      initialAssessmentId={calendarAssessmentId}
                      onEvaluate={handleEvaluateSubmission}
                      onDeleteAssessment={handleDeleteAssessment}
                      onOpenCreateModal={() => setShowTestModal(true)}
                      onAiBusyChange={setAiBusy}
                    />
                  )}

                  {activeWorkspace === 'assignments' && (
                    <AssignmentReviewPortal
                      assessments={assessments}
                      initialAssessmentId={calendarAssessmentId}
                      onEvaluate={handleEvaluateSubmission}
                      onRecordSubmission={handleRecordSubmission}
                      onAiBusyChange={setAiBusy}
                    />
                  )}

                  {activeWorkspace === 'ai_tools' && (
                    <AiToolsWorkspace
                      courseId={selectedCourseId}
                      courseCode={activeCourse?.code}
                      onPublishQuiz={handleCreateAssessment}
                      onOpenQuizInspector={() => setActiveWorkspace('quizzes')}
                    />
                  )}

                  {activeWorkspace === 'interventions' && (
                    <HolisticInterventionPanel
                      students={overview?.students || []}
                      interventions={overview?.interventions || []}
                      onCreateIntervention={handleCreateIntervention}
                    />
                  )}

                  {activeWorkspace === 'comms' && (
                    <CommsMailWorkspace
                      courseId={selectedCourseId}
                      onNotify={announce}
                      onAiBusyChange={setAiBusy}
                    />
                  )}

                  {activeWorkspace === 'security' && (
                    <SecurityAuditWorkspace
                      courseId={selectedCourseId}
                      courseCode={activeCourse?.code}
                      onNotify={announce}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            )}
          </main>
        </div>

        <AnimatePresence>
          {showTestModal && (
            <TestCreatorModal
              courseId={selectedCourseId}
              courseCode={activeCourse?.code}
              onClose={() => setShowTestModal(false)}
              onCreate={handleCreateAssessment}
              onAiBusyChange={setAiBusy}
            />
          )}
        </AnimatePresence>
      </div>
    </>
  )
}
