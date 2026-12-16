import { useEffect, useMemo, useState, type FocusEvent } from 'react'
import { Link } from 'react-router-dom'
import type { CategoryRow } from '../model/budgetMath'
import { monthOf, ordinalDay } from '../model/dates'
import { formatCents, parseCents } from '../model/money'
import { buildReport, monthRange } from '../model/reports'
import { linesOf } from '../model/splits'
import { targetShortfall as shortfall } from '../model/targets'
import { trendPath } from '../model/trend'
import type { BudgetFile, Cents, MonthKey } from '../model/types'
import { useBudget } from '../store/budgetStore'
import { NameInput } from './NameInput'
import { PanelCurve } from './PanelCurve'
import { PanelTransactions } from './PanelTransactions'
import { PanelTrend } from './PanelTrend'
import { Picker } from './Picker'

const TREND_MONTHS = 6

/** Shortfall against the category's monthly target, if it has one. */
export function targetShortfall(row: CategoryRow): Cents {
  return shortfall(row.category, row.assigned)
}

/**
 * Detail panel for one budget category, opened by clicking its name. Shows
 * the month's numbers, holds the monthly target, and assigns To budget money
 * toward it.
 */
export function CategoryPanel({
  file,
  month,
  row,
  toBudget,
  onClose,
}: {
  file: BudgetFile
  month: MonthKey
  row: CategoryRow
  toBudget: Cents
  onClose: () => void
}) {
  const updateCategory = useBudget((s) => s.updateCategory)
  const moveAssigned = useBudget((s) => s.moveAssigned)
  const [targetText, setTargetText] = useState<string | null>(null)
  const [showOptions, setShowOptions] = useState(false)
  const [renaming, setRenaming] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const { category } = row
  const group = file.categoryGroups.find((g) => g.id === category.groupId)
  // Payment categories belong to their card; the app keeps them in the credit card group.
  const isPaymentCategory = file.accounts.some((a) => a.paymentCategoryId === category.id)
  const groupOptions = file.categoryGroups.map((g) => ({ key: g.id, label: g.name }))
  // Same transactions the Activity column counts: this month, on-budget accounts.
  const transactions = useMemo(() => {
    const onBudget = new Set(file.accounts.filter((a) => a.onBudget).map((a) => a.id))
    return file.transactions.flatMap(linesOf).filter((t) => t.categoryId === category.id && onBudget.has(t.accountId) && monthOf(t.date) === month)
  }, [file.transactions, file.accounts, category.id, month])
  // Same figures as the Reports page: net money out per month, ending at this month.
  const trendMonths = useMemo(() => monthRange(month, TREND_MONTHS), [month])
  const trend = useMemo(
    () => buildReport(file, trendMonths).groups.flatMap((g) => g.categories).find((c) => c.category.id === category.id),
    [file, trendMonths, category.id],
  )
  const target = category.target
  const toGo = targetShortfall(row)
  const over = target === undefined ? 0 : Math.max(0, row.assigned - target)
  const progress = target ? Math.min(100, Math.round((100 * row.assigned) / target)) : 0

  const commitTarget = () => {
    if (targetText !== null) {
      const cents = parseCents(targetText)
      if (cents !== null && cents !== (target ?? 0)) updateCategory(category.id, { target: cents > 0 ? cents : undefined })
    }
    setTargetText(null)
  }

  const commitTargetDay = (e: FocusEvent<HTMLInputElement>) => {
    const n = Math.round(Number(e.target.value))
    const targetDay = n >= 1 && n <= 31 ? n : undefined
    if (targetDay !== category.targetDay) updateCategory(category.id, { targetDay })
    else e.target.value = category.targetDay?.toString() ?? ''
  }

  return (
    <aside className="slideover">
      <div className="slideover-head">
        <div>
          {renaming ? (
            <NameInput
              className="rename-category"
              initial={category.name}
              onCommit={(name) => {
                if (name !== category.name) updateCategory(category.id, { name })
                setRenaming(false)
              }}
              onCancel={() => setRenaming(false)}
            />
          ) : (
            <h3>
              <button type="button" className="link rename-title" title="Rename" onClick={() => setRenaming(true)}>
                {category.name}
              </button>
            </h3>
          )}
          <span className="muted">
            {group?.name} · <Link to={trendPath({ kind: 'category', id: category.id })}>Spending over time ›</Link>
          </span>
        </div>
        <button type="button" className="link close" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </div>

      <section className="slideover-stats">
        <div>
          <span className="muted">Assigned</span>
          <strong>{formatCents(row.assigned)}</strong>
        </div>
        <div>
          <span className="muted">Activity</span>
          <strong>{formatCents(row.activity)}</strong>
        </div>
        <div>
          <span className="muted">Available</span>
          <strong className={row.available < 0 ? 'neg' : row.available > 0 ? 'pos' : ''}>{formatCents(row.available)}</strong>
        </div>
      </section>

      <section>
        <h4>Monthly target</h4>
        <div className="target-row">
          <input
            className="target-amount"
            value={targetText ?? (target ? formatCents(target) : '')}
            placeholder="No target"
            onFocus={(e) => e.target.select()}
            onChange={(e) => setTargetText(e.target.value)}
            onBlur={commitTarget}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
              if (e.key === 'Escape') {
                e.stopPropagation()
                setTargetText(null)
                e.currentTarget.blur()
              }
            }}
          />
          {target !== undefined && (
            <>
              <label className="target-day">
                <span className="muted">by the</span>
                <input
                  key={category.targetDay ?? 'none'}
                  type="number"
                  min={1}
                  max={31}
                  placeholder="day"
                  defaultValue={category.targetDay ?? ''}
                  onBlur={commitTargetDay}
                  onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                />
              </label>
              <button type="button" className="link" onClick={() => updateCategory(category.id, { target: undefined, targetDay: undefined })}>
                Remove
              </button>
            </>
          )}
        </div>
        {target === undefined ? (
          <p className="muted">Set how much this category needs each month, then assign toward it from here.</p>
        ) : (
          <>
            <div className={`target-bar ${toGo > 0 ? 'under' : ''}`}>
              <span style={{ width: `${progress}%` }} />
            </div>
            <p className={toGo > 0 ? 'warn-text' : 'muted'}>
              {toGo > 0
                ? `${formatCents(toGo)} to go${category.targetDay ? ` by the ${ordinalDay(category.targetDay)}` : ' this month'}.`
                : over > 0
                  ? `Funded, ${formatCents(over)} over the target.`
                  : 'Funded for this month.'}
            </p>
            {toGo > 0 && (
              <div className="target-actions">
                <button type="button" onClick={() => moveAssigned(month, null, category.id, toGo)}>
                  Assign {formatCents(toGo)}
                </button>
                {toBudget < toGo && (
                  <span className="muted">
                    {toBudget > 0 ? `Only ${formatCents(toBudget)} to budget.` : 'Nothing left to budget.'}
                  </span>
                )}
              </div>
            )}
          </>
        )}
      </section>

      {trend && <PanelCurve file={file} month={month} kind="category" id={category.id} />}

      {trend && trend.total !== 0 && (
        <section>
          <h4>Last {TREND_MONTHS} months</h4>
          <PanelTrend report={trend} months={trendMonths} target={target} />
        </section>
      )}

      <PanelTransactions file={file} transactions={transactions} />

      <section>
        <h4>
          <button type="button" className={`link toggle ${showOptions ? 'open' : ''}`} onClick={() => setShowOptions(!showOptions)}>
            <span className="chevron" /> Options
          </button>
        </h4>
        {showOptions && (
          <>
            {!isPaymentCategory && (
              <div className="option group-option">
                <span>Group</span>
                <Picker options={groupOptions} value={category.groupId} onChange={(groupId) => updateCategory(category.id, { groupId })} />
              </div>
            )}
            <label className="option">
              <input type="checkbox" checked={!!category.reserve} onChange={(e) => updateCategory(category.id, { reserve: e.target.checked })} />
              <span>
                Reserve
                <small className="muted">Savings-style: money here is set aside, and spending from it is a draw, not a living expense.</small>
              </span>
            </label>
            {isPaymentCategory ? (
              <div className="option">
                <span>
                  Hidden
                  <small className="muted">Follows the card: hidden while the account is closed.</small>
                </span>
              </div>
            ) : (
              <label className="option">
                <input type="checkbox" checked={category.hidden} onChange={(e) => updateCategory(category.id, { hidden: e.target.checked })} />
                <span>
                  Hidden
                  <small className="muted">Kept out of the budget table unless "show hidden" is on.</small>
                </span>
              </label>
            )}
          </>
        )}
      </section>
    </aside>
  )
}
