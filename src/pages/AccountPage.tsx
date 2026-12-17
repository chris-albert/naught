import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { AddTransactionForm } from '../components/AddTransactionForm'
import { BalanceHistoryStats, RangePicker } from '../components/BalanceHistoryCard'
import { ReconcilePanel } from '../components/ReconcilePanel'
import { SuggestCategories } from '../components/SuggestCategories'
import { TransactionTable } from '../components/TransactionTable'
import { addDays } from '../model/accountBalances'
import { accountBalance } from '../model/budgetMath'
import { currentDate } from '../model/dates'
import { formatCents } from '../model/money'
import { isUncategorized } from '../model/splits'
import { accountBalancesPath } from './AccountBalancesPage'
import { useBudget } from '../store/budgetStore'

export function AccountPage() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const onlyUncategorized = params.get('filter') === 'uncategorized'
  const file = useBudget((s) => s.file)!
  const [adding, setAdding] = useState(false)
  const [days, setDays] = useState(90)
  const today = currentDate()
  const account = id ? file.accounts.find((a) => a.id === id) : undefined
  // "All accounts" means the open ones; a closed account's rows are on its own page.
  const closedIds = new Set(file.accounts.filter((a) => a.closed).map((a) => a.id))
  const inScope = file.transactions.filter((t) => (account ? t.accountId === account.id : !closedIds.has(t.accountId)))
  const uncategorized = inScope.filter(isUncategorized)
  // Rows categorized while the filter is on stay visible until the filter is
  // left, so you can see what you just did and the rule prompt has a row to sit under.
  const filterKey = `${account?.id ?? 'all'}:${onlyUncategorized}`
  const [kept, setKept] = useState({ key: filterKey, ids: new Set<string>() })
  if (kept.key !== filterKey) setKept({ key: filterKey, ids: new Set() })
  const transactions = onlyUncategorized ? inScope.filter((t) => isUncategorized(t) || kept.ids.has(t.id)) : inScope
  const base = account ? `/app/accounts/${account.id}` : '/app/accounts'
  const balance = account
    ? accountBalance(file, account.id)
    : file.accounts.filter((a) => !a.closed).reduce((sum, a) => sum + accountBalance(file, a.id), 0)

  return (
    <>
      <header className="page-header">
        <h2>{account ? account.name : 'All accounts'}</h2>
        <div className="stat">
          <span className="muted">Balance</span>
          <strong className={balance < 0 ? 'neg' : ''}>{formatCents(balance)}</strong>
        </div>
        {uncategorized.length > 0 && (
          <Link to={onlyUncategorized ? base : `${base}?filter=uncategorized`} className={`filter-chip ${onlyUncategorized ? 'on' : ''}`}>
            {uncategorized.length} uncategorized {onlyUncategorized ? '· show all' : ''}
          </Link>
        )}
        {account && (
          <Link to={accountBalancesPath(account.id)} className="bank-link">
            Balance history ↗
          </Link>
        )}
        {account?.bankUrl && (
          <a href={account.bankUrl} target="_blank" rel="noopener noreferrer" className="bank-link">
            Open bank ↗
          </a>
        )}
        {account && (
          <button className="secondary" onClick={() => setAdding(!adding)}>
            {adding ? 'Done adding' : 'Add transaction'}
          </button>
        )}
      </header>
      <div className="page-body">
      {account && (
        <section className="card">
          <div className="card-head">
            <h3>Balance history</h3>
            <RangePicker days={days} onChange={setDays} />
          </div>
          <BalanceHistoryStats file={file} accountId={account.id} from={addDays(today, 1 - days)} to={today} days={days} />
        </section>
      )}
      {account && <ReconcilePanel file={file} accountId={account.id} />}
      {account && adding && <AddTransactionForm file={file} accountId={account.id} />}
      <SuggestCategories file={file} transactions={inScope} />
      <TransactionTable
        file={file}
        transactions={transactions}
        showAccount={!account}
        recentlyCategorized={onlyUncategorized ? kept.ids : undefined}
        onCategorized={(id) => setKept((k) => ({ ...k, ids: new Set(k.ids).add(id) }))}
      />
      </div>
    </>
  )
}
