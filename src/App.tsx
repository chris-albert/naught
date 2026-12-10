import { useEffect, useState } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { applyBackground, hideBackground } from './background'
import { ConfirmDialog } from './components/ConfirmDialog'
import { Sidebar } from './components/Sidebar'
import { sampleBudget } from './demo/sampleBudget'
import { AccountBalancesPage } from './pages/AccountBalancesPage'
import { AccountPage } from './pages/AccountPage'
import { AccountsPage } from './pages/AccountsPage'
import { AiPage } from './pages/AiPage'
import { AskPage } from './pages/AskPage'
import { BudgetPage } from './pages/BudgetPage'
import { DisplayPage } from './pages/DisplayPage'
import { FilePage } from './pages/FilePage'
import { HomePage } from './pages/HomePage'
import { InsightsPage } from './pages/InsightsPage'
import { LandingPage } from './pages/LandingPage'
import { MonthReviewPage } from './pages/MonthReviewPage'
import { NetWorthPage } from './pages/NetWorthPage'
import { PrivacyPage, TermsPage } from './pages/LegalPages'
import { PayeeRulesPage } from './pages/PayeeRulesPage'
import { ReportsPage } from './pages/ReportsPage'
import { SyncPage } from './pages/SyncPage'
import { TrendPage } from './pages/TrendPage'
import { TrendsPage } from './pages/TrendsPage'
import { WelcomePage, type PendingBudget } from './pages/WelcomePage'
import { YearReviewPage } from './pages/YearReviewPage'
import { fileStorage, forgetHandle, hasPermission, readHandle, rememberedHandle, requestPermission } from './storage/fileStore'
import { forgetDriveFile, hasDriveAccess, openDriveBudget, rememberedDriveFile, supportsGoogleDrive } from './storage/googleDrive'
import { reloadIfChanged, useBudget } from './store/budgetStore'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/demo" element={<DemoPage />} />
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route path="/terms" element={<TermsPage />} />
      <Route path="/app/*" element={<BudgetApp />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

/** Opens the sample budget in memory and jumps into the app. */
function DemoPage() {
  const load = useBudget((s) => s.load)
  const navigate = useNavigate()
  useEffect(() => {
    load(sampleBudget(), null, true)
    navigate('/app/home', { replace: true })
  }, [load, navigate])
  return null
}

function BudgetApp() {
  const file = useBudget((s) => s.file)
  const load = useBudget((s) => s.load)
  const [pending, setPending] = useState<PendingBudget | null>(null)
  const [restoring, setRestoring] = useState(true)
  const [navOpen, setNavOpen] = useState(false)

  // On narrow screens the sidebar is a drawer; close it after navigating.
  const location = useLocation()
  useEffect(() => setNavOpen(false), [location])

  // The background picture belongs to the app only, not the landing or legal pages.
  useEffect(() => {
    void applyBackground()
    return hideBackground
  }, [])

  // On startup, reopen the last file if the browser still lets us.
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        if (useBudget.getState().file) return // the demo, or a file opened before navigating here
        const driveFile = supportsGoogleDrive ? await rememberedDriveFile() : undefined
        if (driveFile) {
          // Without a valid sign-in, reopening needs a click so the browser allows Google's popup.
          const opened = (await hasDriveAccess()) ? await openDriveBudget(driveFile).catch(() => null) : null
          if (cancelled) return
          if (opened) load(opened.data, opened.storage)
          else setPending({ name: `${driveFile.name} from Google Drive`, reopen: () => openDriveBudget(driveFile), forget: forgetDriveFile })
          return
        }
        const handle = await rememberedHandle()
        if (!handle || cancelled) return
        if (await hasPermission(handle)) {
          load(await readHandle(handle), fileStorage(handle))
        } else {
          setPending({
            name: handle.name,
            reopen: async () => ((await requestPermission(handle)) ? { data: await readHandle(handle), storage: fileStorage(handle) } : null),
            forget: forgetHandle,
          })
        }
      } catch (e) {
        console.warn('could not restore last file', e)
      } finally {
        if (!cancelled) setRestoring(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [load])

  // Cmd/Ctrl+Z undoes the last change, with Shift (or Ctrl+Y) redoes it. Text fields keep the browser's own undo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return
      const key = e.key.toLowerCase()
      if (key !== 'z' && key !== 'y') return
      const target = e.target as HTMLElement | null
      if (target && (target.closest('input, textarea, select') || target.isContentEditable)) return
      e.preventDefault()
      const { undo, redo } = useBudget.getState()
      if (key === 'y' || e.shiftKey) redo()
      else undo()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  // Coming back to the tab: pick up anything saved from another device meanwhile.
  useEffect(() => {
    const check = () => {
      if (document.visibilityState === 'visible') void reloadIfChanged()
    }
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [])

  if (restoring) return null
  if (!file) return <WelcomePage pending={pending} onPendingDone={() => setPending(null)} />

  return (
    <div className="layout">
      <ConfirmDialog />
      <Sidebar isOpen={navOpen} />
      {navOpen && <div className="nav-backdrop" onClick={() => setNavOpen(false)} />}
      <main className="content">
        <div className="topbar">
          <button className="icon-button menu" aria-label="Open menu" onClick={() => setNavOpen(true)}>
            ☰
          </button>
          <img src="/icon.svg" alt="" className="brand-icon" />
          <span className="brand">{file.name || 'Naught'}</span>
        </div>
        <Routes>
          <Route path="/" element={<Navigate to="/app/home" replace />} />
          <Route path="home" element={<HomePage />} />
          <Route path="budget" element={<BudgetPage />} />
          <Route path="budget/:month" element={<BudgetPage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="reports/trend" element={<TrendPage />} />
          <Route path="reports/month" element={<MonthReviewPage />} />
          <Route path="reports/month/:month" element={<MonthReviewPage />} />
          <Route path="reports/trends" element={<TrendsPage />} />
          <Route path="reports/insights" element={<InsightsPage />} />
          <Route path="reports/net-worth" element={<NetWorthPage />} />
          <Route path="reports/accounts" element={<AccountBalancesPage />} />
          <Route path="reports/year" element={<YearReviewPage />} />
          <Route path="reports/year/:year" element={<YearReviewPage />} />
          <Route path="ask" element={<AskPage />} />
          <Route path="accounts" element={<AccountPage />} />
          <Route path="accounts/:id" element={<AccountPage />} />
          <Route path="sync" element={<SyncPage />} />
          <Route path="settings" element={<Navigate to="/app/settings/accounts" replace />} />
          <Route path="settings/accounts" element={<AccountsPage />} />
          <Route path="settings/rules" element={<PayeeRulesPage />} />
          <Route path="settings/ai" element={<AiPage />} />
          <Route path="settings/display" element={<DisplayPage />} />
          <Route path="settings/file" element={<FilePage />} />
          <Route path="settings/versions" element={<Navigate to="/app/settings/file" replace />} />
          <Route path="import" element={<Navigate to="/app/settings/file" replace />} />
          <Route path="*" element={<Navigate to="/app/home" replace />} />
        </Routes>
      </main>
    </div>
  )
}
