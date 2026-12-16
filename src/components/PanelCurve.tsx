import { useMemo } from 'react'
import { currentDate, formatMonth, monthOf } from '../model/dates'
import { hasSpending, spendingCurve } from '../model/home'
import { daysInMonth } from '../model/ledger'
import type { BudgetFile, MonthKey } from '../model/types'
import { SpendingCurve } from './SpendingCurve'

/**
 * The Home page's spending curve for the category and group panels: the month on screen day by day
 * against the usual and the target. A past month runs to its last day; a future one shows nothing.
 */
export function PanelCurve({ file, month, kind, id }: { file: BudgetFile; month: MonthKey; kind: 'group' | 'category'; id: string }) {
  const today = currentDate()
  const through = month === monthOf(today) ? today : `${month}-${daysInMonth(month)}`
  const curve = useMemo(() => spendingCurve(file, through, { kind, id }), [file, through, kind, id])

  if (month > monthOf(today) || !hasSpending(curve)) return null
  return (
    <section>
      <h4>{formatMonth(month)} day by day</h4>
      <SpendingCurve curve={curve} monthLabel={formatMonth(month).slice(0, 3)} width={300} height={170} />
    </section>
  )
}
