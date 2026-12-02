import { Fragment, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CategoryTrend } from '../components/CategoryTrend'
import { CumulativeLine } from '../components/CumulativeLine'
import { Info } from '../components/Info'
import { MonthlyBars } from '../components/MonthlyBars'
import { ReportsNav } from '../components/ReportsNav'
import { currentMonth, formatMonth } from '../model/dates'
import { targetAdherence } from '../model/insights'
import { formatCents } from '../model/money'
import { buildReport, monthRange, uncoveredByMonth, unfundedCardDebtByMonth, type CategoryReport, type GroupReport, type MonthSummary } from '../model/reports'
import { trendPath, type TrendScope } from '../model/trend'
import type { Cents } from '../model/types'
import { useBudget } from '../store/budgetStore'

const RANGES = [3, 6, 12, 24]

export function ReportsPage() {
  const file = useBudget((s) => s.file)!
  const updateCategory = useBudget((s) => s.updateCategory)
  const [count, setCount] = useState(12)
  const [showReserves, setShowReserves] = useState(false)
  const [includeReserves, setIncludeReserves] = useState(true)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [openCategory, setOpenCategory] = useState<string | null>(null)
  const months = useMemo(() => monthRange(currentMonth(), count), [count])
  const today = new Date().getDate()
  const report = useMemo(() => buildReport(file, months, today), [file, months, today])
  const targets = useMemo(() => targetAdherence(file, months), [file, months])
  const uncovered = useMemo(() => uncoveredByMonth(file, months), [file, months])
  const unfundedCardDebt = useMemo(() => unfundedCardDebtByMonth(file, months), [file, months])
  const uncoveredNow =uncovered[uncovered.length - 1]
  const vsTargets = targets.totals.actual - targets.totals.target
  const groups = useMemo(() => (includeReserves ? report.groups : withoutReserves(report.groups)), [report, includeReserves])
  const summaries = useMemo(() => (includeReserves ? report.summaries : ignoringReserves(report.summaries)), [report, includeReserves])
  const last = summaries[summaries.length - 1]
  const avgNet = includeReserves ? report.avgNet : Math.round(summaries.reduce((t, s) => t + s.net, 0) / Math.max(1, summaries.length))
  const paymentIds = useMemo(() => new Set(file.accounts.map((a) => a.paymentCategoryId).filter(Boolean)), [file.accounts])
  const isPaymentCategory = (id: string) => paymentIds.has(id)

  const toggle = (id: string) => {
    const next = new Set(collapsed)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setCollapsed(next)
  }

  return (
    <>
      <header className="page-header">
        <h2>Reports</h2>
        <ReportsNav />
        <div className="segmented">
          {RANGES.map((n) => (
            <button key={n} className={count === n ? 'on' : ''} onClick={() => setCount(n)}>
              {n} months
            </button>
          ))}
        </div>
        <label className="muted">
          <input type="checkbox" checked={includeReserves} onChange={(e) => setIncludeReserves(e.target.checked)} /> show reserves
        </label>
      </header>
      <div className="page-body">
        <div className="stat-row">
          <Stat label="Avg monthly income" value={report.avgIncome} />
          <div className="stat" title="Sum of every category's monthly target, against average monthly income">
            <span className="muted">Monthly targets</span>
            <strong className={report.targets > report.avgIncome ? 'neg' : ''}>{formatCents(report.targets)}</strong>
            {report.avgIncome > 0 && <span className="muted">{Math.round((100 * report.targets) / report.avgIncome)}% of income</span>}
          </div>
          {targets.rows.length > 0 && (
            <div
              className="stat"
              title="Average monthly spending in the categories that have a target (for a reserve, what was assigned to it), minus what their targets add up to"
            >
              <span className="muted">Vs targets</span>
              <strong className={vsTargets > 0 ? 'neg' : vsTargets < 0 ? 'pos' : ''}>
                {vsTargets === 0 ? '—' : `${vsTargets > 0 ? '▲' : '▼'} ${formatCents(Math.abs(vsTargets))}`}
              </strong>
              <span className="muted">{formatCents(targets.totals.actual)} avg actual</span>
            </div>
          )}
          <Stat label="Avg living spending" value={report.avgLiving} />
          {includeReserves && <Stat label="Avg set aside" value={report.avgSetAside} signed />}
          <Stat label="Avg monthly net" value={avgNet} signed />
          <div className="stat">
            <span className="muted">Savings rate</span>
            <strong className={report.savingsRate !== null && report.savingsRate < 0 ? 'neg' : ''}>
              {report.savingsRate === null ? '—' : `${Math.round(report.savingsRate * 100)}%`}
            </strong>
          </div>
          <div className="stat">
            <span className="muted">Uncategorized this month</span>
            <strong className={last.uncategorized ? 'warn-text' : ''}>{last.uncategorized}</strong>
          </div>
          <div className="stat" title="Overspent categories this month that have not been covered yet">
            <span className="muted">Uncovered this month</span>
            <strong className={uncoveredNow ? 'warn-text' : ''}>{formatCents(uncoveredNow)}</strong>
          </div>
        </div>

        <section className="card">
          <h3>Income vs living spending</h3>
          <MonthlyBars summaries={summaries} />
          <CumulativeLine summaries={summaries} />
        </section>

        <section className="card">
          <h3>
            Reserve categories{' '}
            <button className="link" onClick={() => setShowReserves(!showReserves)}>
              {showReserves ? 'hide' : `${file.categories.filter((c) => c.reserve).length} marked · edit`}
            </button>
          </h3>
          <p className="muted">
            Reserves are sinking funds: vacation, buffer, investments. Money assigned to them counts as set aside in that
            month; spending from them later is a draw and does not count against that later month.
          </p>
          {showReserves && (
            <div className="reserve-grid">
              {file.categoryGroups.map((g) => {
                const cats = file.categories.filter((c) => c.groupId === g.id && !isPaymentCategory(c.id))
                if (cats.length === 0) return null
                return (
                  <div key={g.id} className="reserve-group">
                    <strong>{g.name}</strong>
                    {cats.map((c) => (
                      <label key={c.id}>
                        <input type="checkbox" checked={!!c.reserve} onChange={(e) => updateCategory(c.id, { reserve: e.target.checked })} /> {c.name}
                      </label>
                    ))}
                  </div>
                )
              })}
            </div>
          )}
        </section>

        {report.movers.length > 0 && (
          <section className="card">
            <h3>Biggest swings so far in {formatMonth(last.month)}</h3>
            <p className="muted">
              Spending through the {ordinal(today)}, compared with each category's average through the {ordinal(today)} of the earlier months in this
              range.
            </p>
            <ul className="movers">
              {report.movers.map((c) => (
                <Mover key={c.category.id} c={c} />
              ))}
            </ul>
          </section>
        )}

        <table className="grid report">
          <thead>
            <tr>
              <th>Category</th>
              {months.map((m) => (
                <th key={m} className="num">
                  {shortMonth(m)}
                </th>
              ))}
              <th className="num">Average</th>
              <th className="num">Total</th>
            </tr>
          </thead>
          <tbody>
            <SummaryRow
              label="Income"
              info="Money that came in this month: everything categorized as Income, plus any deposit that landed directly in a category (like a paycheck parked in Buffer). Transfers between your own accounts do not count."
              values={summaries.map((s) => s.income)}
            />
            <SummaryRow
              label="Living spending"
              info="What you spent from your everyday categories, after refunds. Reserve categories are not included. This is the number your savings rate is based on."
              values={summaries.map((s) => s.living)}
            />
            {includeReserves && (
              <>
                <SummaryRow
                  label="Set aside"
                  info="Money moved into reserve categories this month: what you assigned to them plus any deposit landing in them. It counts against this month so that spending it later does not. Negative when you pulled money back out of a reserve."
                  values={summaries.map((s) => s.setAside)}
                  signed
                />
                <SummaryRow
                  label="Drawn from reserves"
                  info="Money spent out of reserve categories, like paying for the vacation you saved for. It was already counted in the month it was set aside, so it does not reduce this month's net. Shown so you can see how much your reserves are being used."
                  values={summaries.map((s) => s.drawn)}
                />
              </>
            )}
            <SummaryRow
              label="Net"
              info={
                includeReserves
                  ? 'Income minus living spending minus set aside: what was left over this month after everyday spending and funding your reserves.'
                  : 'Income minus living spending: what was left over this month after everyday spending.'
              }
              values={summaries.map((s) => s.net)}
              signed
            />
            {targets.rows.length > 0 && (
              <>
                <SummaryRow
                  label="Targets"
                  info="What every category's monthly target adds up to. Targets are what is set today, so the same figure applies to every month shown."
                  values={months.map(() => targets.totals.target)}
                />
                <SummaryRow
                  label="Vs targets"
                  info="Spending in the categories that have a target (for a reserve, what was assigned to it) minus their targets. Above zero means more went out than planned."
                  values={targets.totals.actualByMonth.map((v) => v - targets.totals.target)}
                  signed
                  overIsBad
                />
              </>
            )}
            <SummaryRow
              label="Uncovered"
              info="Overspending left in categories at the end of the month: every negative balance added up, credit card payment categories aside. It does not roll over. The part paid in cash came out of the next month's To Budget; the part paid on a credit card became card debt with no money set aside for it. Cover it by assigning more to the category in that month."
              values={uncovered}
              signed
              overIsBad
            />
            <SummaryRow
              label="Unfunded card debt"
              info="What your credit cards owed at the end of the month beyond the money in their payment categories. It builds up from a card's starting balance, card overspending that was never covered, and uncategorized card transactions. It does not reset: it stays until you assign money to the card's payment category."
              values={unfundedCardDebt}
              signed
              overIsBad
              noTotals
            />
            <SummaryRow
              label="Cumulative net"
              info="A running total of each month's net, starting from zero at the first month shown. Going up means you are ending more months ahead than behind over this range."
              values={summaries.map((s) => s.cumulativeNet)}
              signed
              noTotals
            />
          </tbody>
          {groups.map((g) => {
            const max = Math.max(1, ...g.categories.flatMap((c) => c.byMonth))
            return (
              <tbody key={g.group.id}>
                <tr className={`group-row ${collapsed.has(g.group.id) ? 'collapsed' : ''}`} onClick={() => toggle(g.group.id)}>
                  <th>
                    <span className="chevron">▾</span> {g.group.name}
                    <Drill scope={{ kind: 'group', id: g.group.id }} />
                  </th>
                  {g.byMonth.map((v, i) => (
                    <th key={months[i]} className="num">
                      {cell(v)}
                    </th>
                  ))}
                  <th className="num">{formatCents(g.average)}</th>
                  <th className="num">{formatCents(g.total)}</th>
                </tr>
                {!collapsed.has(g.group.id) &&
                  g.categories
                    .filter((c) => c.total !== 0)
                    .map((c) => (
                      <Fragment key={c.category.id}>
                        <tr
                          className={`category-row ${openCategory === c.category.id ? 'open' : ''}`}
                          onClick={() => setOpenCategory(openCategory === c.category.id ? null : c.category.id)}
                        >
                          <td>
                            <span className="chevron">▾</span> {c.category.name}
                            {c.category.reserve && <span className="tag">reserve</span>}
                            <Drill scope={{ kind: 'category', id: c.category.id }} />
                          </td>
                          {c.byMonth.map((v, i) => (
                            <td key={months[i]} className="num heat" style={{ '--heat': v > 0 ? Math.min(1, v / max) : 0 } as React.CSSProperties}>
                              {cell(v)}
                            </td>
                          ))}
                          <td className="num">{formatCents(c.average)}</td>
                          <td className="num">{formatCents(c.total)}</td>
                        </tr>
                        {openCategory === c.category.id && <CategoryTrend report={c} months={months} />}
                      </Fragment>
                    ))}
              </tbody>
            )
          })}
        </table>
      </div>
    </>
  )
}

/** Month summaries as if reserves did not exist: nothing set aside or drawn, net is income minus living. */
function ignoringReserves(summaries: MonthSummary[]): MonthSummary[] {
  let cumulative = 0
  return summaries.map((s) => {
    const net = s.income - s.living
    cumulative += net
    return { ...s, setAside: 0, drawn: 0, net, cumulativeNet: cumulative }
  })
}

/** Drop reserve categories from each group and recompute the group totals from what is left. */
function withoutReserves(groups: GroupReport[]): GroupReport[] {
  return groups
    .map((g) => {
      const categories = g.categories.filter((c) => !c.category.reserve)
      const byMonth = g.byMonth.map((_, i) => categories.reduce((t, c) => t + c.byMonth[i], 0))
      const total = byMonth.reduce((t, v) => t + v, 0)
      return { ...g, categories, byMonth, total, average: byMonth.length ? Math.round(total / byMonth.length) : 0 }
    })
    .filter((g) => g.categories.length > 0)
}

function SummaryRow({
  label,
  info,
  values,
  signed = false,
  overIsBad = false,
  noTotals = false,
}: {
  label: string
  info: string
  values: Cents[]
  signed?: boolean
  /** Flip the colors: a positive figure is the bad one. */
  overIsBad?: boolean
  noTotals?: boolean
}) {
  const total = values.reduce((t, v) => t + v, 0)
  const average = values.length ? Math.round(total / values.length) : 0
  const [neg, pos] = overIsBad ? ['soft-pos', 'soft-neg'] : ['soft-neg', 'soft-pos']
  const cls = (v: Cents) => (signed ? (v < 0 ? neg : v > 0 ? pos : '') : '')
  const show = (v: Cents) => (v === 0 ? <span className="muted">–</span> : formatCents(v))
  return (
    <tr className="total-row">
      <th>
        {label}
        <Info text={info} />
      </th>
      {values.map((v, i) => (
        <td key={i} className={`num ${cls(v)}`}>
          {show(v)}
        </td>
      ))}
      <td className={`num ${cls(average)}`}>{noTotals ? '' : formatCents(average)}</td>
      <td className={`num ${cls(total)}`}>{noTotals ? '' : formatCents(total)}</td>
    </tr>
  )
}

function Stat({ label, value, signed = false }: { label: string; value: Cents; signed?: boolean }) {
  return (
    <div className="stat">
      <span className="muted">{label}</span>
      <strong className={signed ? (value < 0 ? 'neg' : 'pos') : ''}>{formatCents(value)}</strong>
    </div>
  )
}

function Mover({ c }: { c: CategoryReport }) {
  const up = c.deltaVsAverage > 0
  return (
    <li>
      <Link className="mover-name" to={trendPath({ kind: 'category', id: c.category.id })} title="Spending over time">
        {c.category.name}
      </Link>
      <span className={`mover-delta ${up ? 'soft-neg' : 'soft-pos'}`}>
        {up ? '▲' : '▼'} {formatCents(Math.abs(c.deltaVsAverage))}
      </span>
      <span className="muted">
        {formatCents(c.soFar)} vs {formatCents(c.soFarAverage)} avg
      </span>
    </li>
  )
}

/** Link to the drill-down page for a row; shown on hover so the row's own click still toggles it. */
function Drill({ scope }: { scope: TrendScope }) {
  return (
    <Link className="drill" to={trendPath(scope)} title="Spending over time" onClick={(e) => e.stopPropagation()}>
      ↗
    </Link>
  )
}

/** Report cells: money out as a plain number, net money in as a green "+" figure. */
const cell = (v: Cents) =>
  v === 0 ? <span className="muted">–</span> : v < 0 ? <span className="soft-pos">+{formatCents(-v)}</span> : formatCents(v)

function ordinal(n: number): string {
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'] as const)[n % 10] ?? 'th'
  return `${n}${suffix}`
}

function shortMonth(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' })
}
