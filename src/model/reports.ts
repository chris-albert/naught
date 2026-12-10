import { computeMonth } from './budgetMath'
import { addMonths, monthOf } from './dates'
import { isUncategorized, linesOf } from './splits'
import { INCOME_CATEGORY_ID, type BudgetFile, type Category, type CategoryGroup, type Cents, type MonthKey } from './types'

export interface MonthSummary {
  month: MonthKey
  /** Income category plus money that arrived directly in categories (a paycheck parked in Buffer). */
  income: Cents
  /** Net money out of non-reserve categories. */
  living: Cents
  /** Money moved into reserves this month: assigned to reserve categories plus inflows landing in them. Can be negative when reserves are released. */
  setAside: Cents
  /** Money spent out of reserve categories. Not counted against the month. */
  drawn: Cents
  /** income - living - setAside */
  net: Cents
  cumulativeNet: Cents
  uncategorized: number
}

export interface CategoryReport {
  category: Category
  /** Net money out per month, aligned with `months`. Negative = net money in. */
  byMonth: Cents[]
  total: Cents
  average: Cents
  /** Net money out through `throughDay` of the last month. */
  soFar: Cents
  /** Average net money out through `throughDay` of the months before the last one. */
  soFarAverage: Cents
  /** soFar - soFarAverage */
  deltaVsAverage: Cents
}

export interface GroupReport {
  group: CategoryGroup
  categories: CategoryReport[]
  byMonth: Cents[]
  total: Cents
  average: Cents
}

export interface Report {
  months: MonthKey[]
  summaries: MonthSummary[]
  groups: GroupReport[]
  avgIncome: Cents
  avgLiving: Cents
  avgSetAside: Cents
  avgNet: Cents
  /** Sum of the monthly targets on visible categories: what the plan spends before the month starts. */
  targets: Cents
  /** (income - living) / income: the share of income not spent on living, or null without income. */
  savingsRate: number | null
  /** Non-reserve categories with the biggest swing in the last month, through `throughDay`, versus the same window in the earlier months. */
  movers: CategoryReport[]
}

export function monthRange(end: MonthKey, count: number): MonthKey[] {
  const out: MonthKey[] = []
  for (let i = count - 1; i >= 0; i--) out.push(addMonths(end, -i))
  return out
}

/**
 * Month-by-month report for on-budget accounts.
 *
 * Categories are either living or reserve. Living spending is the net outflow of
 * living categories (refunds reduce it). Money entering any category directly
 * counts as income. Reserves are sinking funds: assigning to them (or money
 * landing in them) is "set aside" and counts against the month; spending from
 * them is a "draw" that was already paid for when it was set aside. Credit card
 * payment categories are excluded, and so are transfers between your own
 * accounts even when categorized (moving money to an investment account is not
 * spending, and moving it back is not income). Each line of a split transaction
 * counts under its own category.
 *
 * `throughDay` is the day of month the last month runs through (today, when the
 * last month is the current one). Movers compare spending through that day with
 * the same window in earlier months, so a half-finished month is not read as low.
 */
export function buildReport(file: BudgetFile, months: MonthKey[], throughDay = 31): Report {
  const index = new Map(months.map((m, i) => [m, i]))
  const onBudget = new Set(file.accounts.filter((a) => a.onBudget).map((a) => a.id))
  const paymentCategoryIds = new Set(file.accounts.map((a) => a.paymentCategoryId).filter(Boolean))
  const categories = file.categories.filter((c) => !paymentCategoryIds.has(c.id))
  const byId = new Map(categories.map((c) => [c.id, c]))

  const outflow = new Map<string, Cents[]>() // positive: money out
  const inflow = new Map<string, Cents[]>() // positive: money in
  const soFar = new Map<string, Cents[]>() // net money out through throughDay
  for (const c of categories) {
    outflow.set(c.id, months.map(() => 0))
    inflow.set(c.id, months.map(() => 0))
    soFar.set(c.id, months.map(() => 0))
  }
  const incomeCat = months.map(() => 0)
  const uncategorized = months.map(() => 0)

  for (const whole of file.transactions) {
    if (!onBudget.has(whole.accountId) || whole.transferAccountId) continue
    const i = index.get(monthOf(whole.date))
    if (i === undefined) continue
    if (isUncategorized(whole)) uncategorized[i]++
    for (const t of linesOf(whole)) {
      if (t.categoryId === INCOME_CATEGORY_ID) {
        if (t.payee !== 'Starting Balance') incomeCat[i] += t.amount
      } else if (t.categoryId && byId.has(t.categoryId)) {
        if (t.amount < 0) outflow.get(t.categoryId)![i] -= t.amount
        else inflow.get(t.categoryId)![i] += t.amount
        if (dayOf(t.date) <= throughDay) soFar.get(t.categoryId)![i] -= t.amount
      }
    }
  }

  const categoryReport = (c: Category): CategoryReport => {
    const byMonth = months.map((_, i) => outflow.get(c.id)![i] - inflow.get(c.id)![i])
    const window = soFar.get(c.id)!
    const last = window[window.length - 1] ?? 0
    const soFarAverage = avg(window.slice(0, -1))
    return { category: c, byMonth, total: sum(byMonth), average: avg(byMonth), soFar: last, soFarAverage, deltaVsAverage: last - soFarAverage }
  }

  const groups: GroupReport[] = file.categoryGroups
    .map((group) => {
      const cats = categories.filter((c) => c.groupId === group.id).map(categoryReport)
      const byMonth = months.map((_, i) => sum(cats.map((c) => c.byMonth[i])))
      return { group, categories: cats, byMonth, total: sum(byMonth), average: avg(byMonth) }
    })
    .filter((g) => g.categories.length > 0)

  const living = categories.filter((c) => !c.reserve)
  const reserves = categories.filter((c) => c.reserve)

  const summaries: MonthSummary[] = []
  let cumulative = 0
  months.forEach((month, i) => {
    // living: net per category; a net inflow into a living category is income
    let livingOut = 0
    let livingIn = 0
    for (const c of living) {
      const net = outflow.get(c.id)![i] - inflow.get(c.id)![i]
      if (net >= 0) livingOut += net
      else livingIn -= net
    }
    let reserveIn = 0
    let drawn = 0
    let reserveAssigned = 0
    for (const c of reserves) {
      reserveIn += inflow.get(c.id)![i]
      drawn += outflow.get(c.id)![i]
      reserveAssigned += file.assigned[month]?.[c.id] ?? 0
    }
    const income = incomeCat[i] + livingIn + reserveIn
    const setAside = reserveAssigned + reserveIn
    const net = income - livingOut - setAside
    cumulative += net
    summaries.push({ month, income, living: livingOut, setAside, drawn, net, cumulativeNet: cumulative, uncategorized: uncategorized[i] })
  })

  const avgIncome = avg(summaries.map((s) => s.income))
  const avgLiving = avg(summaries.map((s) => s.living))
  const reserveIds = new Set(reserves.map((c) => c.id))
  const movers = groups
    .flatMap((g) => g.categories)
    .filter((c) => !reserveIds.has(c.category.id) && c.total > 0)
    .sort((a, b) => Math.abs(b.deltaVsAverage) - Math.abs(a.deltaVsAverage))
    .slice(0, 6)

  return {
    months,
    summaries,
    groups,
    avgIncome,
    avgLiving,
    avgSetAside: avg(summaries.map((s) => s.setAside)),
    avgNet: avg(summaries.map((s) => s.net)),
    targets: sum(categories.filter((c) => !c.hidden).map((c) => c.target ?? 0)),
    savingsRate: avgIncome > 0 ? (avgIncome - avgLiving) / avgIncome : null,
    movers,
  }
}

/**
 * Living spending as a share of income over `summaries`, both added up across
 * the months: 1 is spending exactly what came in, above 1 is spending more.
 * The other side of the savings rate. Null without income.
 */
export function burnRate(summaries: MonthSummary[]): number | null {
  const income = sum(summaries.map((s) => s.income))
  return income > 0 ? sum(summaries.map((s) => s.living)) / income : null
}

/**
 * Overspending left uncovered at the end of each month: the sum of every
 * category's negative available, as a positive amount. It does not carry
 * forward, so each month stands on its own. Credit card payment categories
 * are left out: one goes negative when the card is paid more than was set
 * aside for it, which is paying down debt, not new overspending.
 */
export function uncoveredByMonth(file: BudgetFile, months: MonthKey[]): Cents[] {
  const paymentCategoryIds = new Set(file.accounts.map((a) => a.paymentCategoryId).filter(Boolean))
  return months.map((m) => {
    let total = 0
    for (const g of computeMonth(file, m).groups)
      for (const r of g.rows) if (r.available < 0 && !paymentCategoryIds.has(r.category.id)) total -= r.available
    return total
  })
}

/**
 * Credit card debt with no money set aside for it at the end of each month:
 * what the cards owe beyond what their payment categories hold. Unlike
 * uncovered overspending it is a standing balance, so it stays until money is
 * assigned to the payment category.
 */
export function unfundedCardDebtByMonth(file: BudgetFile, months: MonthKey[]): Cents[] {
  const cards = file.accounts.filter((a) => a.onBudget && a.type === 'credit' && a.paymentCategoryId)
  const cardIds = new Set(cards.map((a) => a.id))
  return months.map((m) => {
    const balance = new Map<string, Cents>()
    for (const t of file.transactions) {
      if (cardIds.has(t.accountId) && monthOf(t.date) <= m) balance.set(t.accountId, (balance.get(t.accountId) ?? 0) + t.amount)
    }
    const owed = new Map<string, Cents>() // payment category id -> owed on its cards
    for (const a of cards) owed.set(a.paymentCategoryId!, (owed.get(a.paymentCategoryId!) ?? 0) - (balance.get(a.id) ?? 0))
    let total = 0
    for (const g of computeMonth(file, m).groups) {
      for (const r of g.rows) total += Math.max(0, (owed.get(r.category.id) ?? 0) - Math.max(0, r.available))
    }
    return total
  })
}

function sum(xs: number[]): number {
  let t = 0
  for (const x of xs) t += x
  return t
}

function avg(xs: number[]): number {
  return xs.length ? Math.round(sum(xs) / xs.length) : 0
}

function dayOf(isoDate: string): number {
  return Number(isoDate.slice(8, 10))
}
