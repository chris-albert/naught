import { computeMonth, type CategoryRow } from './budgetMath'
import { monthOf } from './dates'
import { avg, countedLines, dayOf, daysInMonth, sinceFirstActivity, spendingCategories } from './ledger'
import { netWorthHistory } from './netWorth'
import { reconcile, type Reconciliation } from './reconcile'
import { monthRange } from './reports'
import { isUncategorized } from './splits'
import { targetShortfall } from './targets'
import { buildTrend, type TrendScope } from './trend'
import type { BudgetFile, Category, Cents, MonthKey, Transaction } from './types'

const RECENT = 8

/** What the Home page leads with: where the budget stands today and what is waiting on you. */
export interface Home {
  month: MonthKey
  toBudget: Cents
  /** Transactions still needing a category, in any account. */
  uncategorized: number
  /** Categories with a negative balance this month, worst first. */
  overspent: CategoryRow[]
  /** Visible categories assigned less than their target this month, and how much they are short in total. */
  underfunded: { count: number; total: Cents }
  /** Open accounts whose cleared balance does not tie out to what the bank reported. */
  unmatched: Reconciliation[]
  netWorth: Cents
  /** Net worth now minus net worth at the end of last month. */
  netWorthChange: Cents
  /** The latest transactions dated today or earlier, newest first. */
  recent: Transaction[]
}

export function buildHome(file: BudgetFile, today: string): Home {
  const month = monthOf(today)
  const budget = computeMonth(file, month, month)
  const rows = budget.groups.flatMap((g) => g.rows)

  const shortfalls = rows.filter((r) => !r.category.hidden).map((r) => targetShortfall(r.category, r.assigned)).filter((s) => s > 0)
  const worth = netWorthHistory(file, monthRange(month, 2))

  return {
    month,
    toBudget: budget.toBudget,
    uncategorized: file.transactions.filter(isUncategorized).length,
    overspent: rows.filter((r) => r.available < 0).sort((a, b) => a.available - b.available),
    underfunded: { count: shortfalls.length, total: shortfalls.reduce((t, s) => t + s, 0) },
    unmatched: file.accounts
      .filter((a) => !a.closed)
      .map((a) => reconcile(file, a.id))
      .filter((r): r is Reconciliation => r !== null && r.difference !== 0),
    netWorth: worth.net,
    netWorthChange: worth.changeLastMonth,
    recent: file.transactions
      .filter((t) => t.date <= today)
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
      .slice(0, RECENT),
  }
}

/** Spending as it adds up through the month, against how it usually adds up: all living spending, or one group, category or payee. */
export interface SpendingCurve {
  /** Net spending through each day of the month so far; index 0 is the 1st, the last is today. */
  actual: Cents[]
  /** The same through each day of the month, averaged over the earlier months. Empty when none of them had spending. */
  usual: Cents[]
  /** A straight line to the month's target, the monthly targets of the categories counted added up; the last day is the full target. Empty without any. */
  target: Cents[]
}

/**
 * Counts what the reports count as living spending (see ledger.ts), refunds netted
 * out, reserves left out. A short month holds its final total through the days it
 * does not have, so the 31st of the average is every month's full total.
 *
 * With a scope it counts what the trend page counts for it (see trend.ts), reserves
 * included. A month the scope was quiet in then averages in as zero, as it does in
 * the month review's pace, so a yearly bill is not read as a monthly one.
 */
export function spendingCurve(file: BudgetFile, today: string, scope?: TrendScope, window = 12): SpendingCurve {
  const month = monthOf(today)
  const months = monthRange(month, window + 1)
  const index = new Map(months.map((m, i) => [m, i]))
  const categories = spendingCategories(file)
  const through = months.map(() => new Array<Cents>(31).fill(0))

  const living = (t: Transaction) => {
    const category = t.categoryId ? categories.get(t.categoryId) : undefined
    return !!category && !category.reserve
  }
  const lines = scope ? buildTrend(file, months, scope).transactions : countedLines(file).filter(living)
  for (const t of lines) {
    const i = index.get(monthOf(t.date))
    if (i !== undefined) through[i][dayOf(t.date) - 1] -= t.amount
  }
  for (const days of through) for (let d = 1; d < days.length; d++) days[d] += days[d - 1]

  const spent = through.slice(0, -1).filter((days) => days[30] > 0)
  const earlier = scope && spent.length ? sinceFirstActivity(file, months.slice(0, -1)).map((m) => through[index.get(m)!]) : spent
  const targeted = (c: Category) => {
    if (!scope) return !c.reserve && !c.hidden
    if (scope.kind === 'category') return c.id === scope.id
    return scope.kind === 'group' && c.groupId === scope.id && !c.hidden
  }
  const target = [...categories.values()].filter(targeted).reduce((t, c) => t + (c.target ?? 0), 0)
  const length = daysInMonth(month)
  return {
    actual: through[through.length - 1].slice(0, dayOf(today)),
    usual: earlier.length ? Array.from({ length }, (_, d) => avg(earlier.map((days) => days[d]))) : [],
    target: target > 0 ? Array.from({ length }, (_, d) => Math.round((target * (d + 1)) / length)) : [],
  }
}

/** False when the curve has no spending to draw, this month or usually: an unused category, or a payee that only pays you. */
export function hasSpending(curve: SpendingCurve): boolean {
  return [...curve.actual, ...curve.usual].some((v) => v > 0)
}
