import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeftIcon, CheckIcon } from '@primer/octicons-react'
import { api } from '../api'
import { useAuth } from '../auth'
import { useLoad } from '../useLoad'
import { ErrorState, Labels, Skeletons } from '../components'
import { STATUSES } from './Saved'

function Step({ n, done, title, id, children }) {
  return (
    <section className="section" aria-labelledby={id}>
      <h2 id={id} className="step-title">
        <span className={done ? 'step done' : 'step'} aria-hidden="true">{done ? <CheckIcon size={12} /> : n}</span>
        {title}
      </h2>
      {children}
    </section>
  )
}

// Asks before an action that throws away the current split.
function Confirm({ message, action, busy, onConfirm, onCancel }) {
  return (
    <div className="confirm" role="alert">
      <p>{message}</p>
      <div className="actions">
        <button className="btn destructive" onClick={onConfirm} disabled={busy}>{action}</button>
        <button className="btn quiet" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  )
}

function Members({ team, me, isOwner, onChanged, onLeft }) {
  const [query, setQuery] = useState('')
  const [options, setOptions] = useState([])
  const [state, setState] = useState({ error: null, note: null })
  const act = async (fn) => {
    setState({ error: null, note: null })
    try {
      await fn()
    } catch (err) {
      setState({ error: err.message, note: null })
    }
  }
  const onChange = async (e) => {
    const q = e.target.value
    setQuery(q)
    if (q.trim().length >= 2) {
      setOptions(await api(`/teams/${team.team_id}/invite-suggestions?q=${encodeURIComponent(q.trim())}`).catch(() => []))
    }
  }
  const invite = (e) => {
    e.preventDefault()
    const name = query.trim().replace(/^@/, '')
    act(async () => {
      await api(`/teams/${team.team_id}/members`, { method: 'POST', body: { github_username: name } })
      setQuery('')
      setOptions([])
      setState({ error: null, note: `Invited @${name}. They join once they accept from their Teams page.` })
      onChanged()
    })
  }
  const remove = (m) => act(async () => {
    await api(`/teams/${team.team_id}/members/${m.user_id}`, { method: 'DELETE' })
    m.user_id === me ? onLeft() : onChanged()
  })
  const joined = team.members.filter((m) => m.accepted).length

  return (
    <Step n={1} done={joined > 1} title="Add teammates" id="members-h">
      <ul className="members">
        {team.members.map((m) => (
          <li key={m.user_id}>
            <strong>@{m.github_username}</strong>
            {m.role === 'owner' && <span className="role">Owner</span>}
            {!m.accepted && <span className="role pending">Invited</span>}
            {/* Owners delete the team instead of leaving, so a team is never left without an owner. */}
            {(m.user_id === me ? m.role !== 'owner' : isOwner) && (
              <button className="btn quiet small" onClick={() => remove(m)}>
                {m.user_id === me ? 'Leave team' : m.accepted ? 'Remove' : 'Cancel invite'}
              </button>
            )}
          </li>
        ))}
      </ul>
      {isOwner && (
        <form className="inline-form" onSubmit={invite}>
          <label className="sr-only" htmlFor="member">Teammate's GitHub username</label>
          <input className="input" id="member" list="member-options" required maxLength={40} value={query} onChange={onChange}
            placeholder="Start typing a GitHub username" autoComplete="off" autoCapitalize="none" spellCheck={false} />
          <datalist id="member-options">{options.map((o) => <option key={o.github_username} value={o.github_username} />)}</datalist>
          <button className="btn secondary" type="submit">Invite</button>
        </form>
      )}
      {isOwner && joined === 1 && !state.note && (
        <p className="hint">Teammates need a Starpull account. Invite them by their GitHub username.</p>
      )}
      {state.note && <p className="hint" role="status">{state.note}</p>}
      {state.error && <p className="error-text" role="alert">{state.error}</p>}
    </Step>
  )
}

function Target({ team, isOwner, assigned, onChanged }) {
  const suggestions = useLoad(() => (isOwner ? api(`/teams/${team.team_id}/suggested-repos`) : Promise.resolve([])),
    [team.team_id, team.members.filter((m) => m.accepted).length, isOwner])
  const [query, setQuery] = useState('')
  const [options, setOptions] = useState([])
  const [pending, setPending] = useState(null)
  const [state, setState] = useState({ busy: false, error: null })

  const save = async (fullName) => {
    setState({ busy: true, error: null })
    try {
      await api(`/teams/${team.team_id}/target`, { method: 'PUT', body: { full_name: fullName } })
      setState({ busy: false, error: null })
      setPending(null)
      setQuery('')
      onChanged()
    } catch (err) {
      setState({ busy: false, error: err.message })
    }
  }
  // Switching projects clears the current split, so ask first when there is one.
  const pick = (fullName) => {
    if (fullName.toLowerCase() === team.target_repo?.toLowerCase()) return
    assigned > 0 ? setPending(fullName) : save(fullName)
  }
  const onSearch = async (e) => {
    const q = e.target.value
    setQuery(q)
    if (q.trim().length >= 2) setOptions(await api(`/repos?q=${encodeURIComponent(q.trim())}`).catch(() => []))
  }

  return (
    <Step n={2} done={!!team.target_repo} title="Pick a project" id="target-h">
      <p>
        {team.target_repo
          ? <>The team is contributing to <Link to={`/search?q=${encodeURIComponent(team.target_repo)}`}><strong>{team.target_repo}</strong></Link>.</>
          : isOwner ? 'Choose the project whose open issues the team will split.' : 'The team owner hasn\'t picked a project yet.'}
      </p>
      {isOwner && (
        <>
          {suggestions.loading ? <Skeletons count={1} /> : suggestions.error ? (
            <ErrorState error={suggestions.error} onRetry={suggestions.reload} />
          ) : suggestions.data.length > 0 && (
            <div>
              <h3 className="sub-h">Suggested for your team</h3>
              <ul className="picks">
                {suggestions.data.map((r) => {
                  const current = r.full_name.toLowerCase() === team.target_repo?.toLowerCase()
                  return (
                    <li key={r.full_name}>
                      <div>
                        <strong>{r.full_name}</strong>
                        <span className="muted">
                          {[r.primary_language, `${r.beginner_issues} beginner ${r.beginner_issues === 1 ? 'issue' : 'issues'}`,
                            `uses ${r.shared_packages} of your team's packages`].filter(Boolean).join(' · ')}
                        </span>
                      </div>
                      {current
                        ? <span className="role">Current</span>
                        : <button className="btn secondary small" onClick={() => pick(r.full_name)} disabled={state.busy}>Pick</button>}
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
          <form className="inline-form" onSubmit={(e) => { e.preventDefault(); if (query.trim()) pick(query.trim()) }}>
            <label className="sr-only" htmlFor="target">Any tracked project (owner/name)</label>
            <input className="input" id="target" list="repo-options" value={query} onChange={onSearch}
              placeholder="Or search every tracked project" autoComplete="off" autoCapitalize="none" spellCheck={false} />
            <datalist id="repo-options">
              {options.map((o) => <option key={o.full_name} value={o.full_name}>{o.primary_language}</option>)}
            </datalist>
            <button className="btn secondary" type="submit" disabled={state.busy}>Pick</button>
          </form>
        </>
      )}
      {pending && (
        <Confirm message={`Switching to ${pending} clears the current ${assigned} assignments.`} action="Switch project"
          busy={state.busy} onConfirm={() => save(pending)} onCancel={() => setPending(null)} />
      )}
      {state.error && <p className="error-text" role="alert">{state.error}</p>}
    </Step>
  )
}

function Split({ team, me, isOwner, assignments, onSaved }) {
  const [confirming, setConfirming] = useState(false)
  const [perMember, setPerMember] = useState('3')
  const [state, setState] = useState({ busy: false, error: null })
  const split = async () => {
    setState({ busy: true, error: null })
    try {
      assignments.setData(await api(`/teams/${team.team_id}/split`, { method: 'POST', body: { per_member: Number(perMember) } }))
      setState({ busy: false, error: null })
      setConfirming(false)
    } catch (err) {
      setState({ busy: false, error: err.message })
    }
  }
  const save = async (a) => {
    try {
      await api('/saved', { method: 'POST', body: { issue_id: a.issue_id } })
    } catch (err) {
      if (err.status !== 409) return setState({ busy: false, error: err.message })
    }
    assignments.setData(assignments.data.map((x) => (x.issue_id === a.issue_id ? { ...x, saved: true } : x)))
    onSaved()
  }
  const byMember = new Map()
  for (const a of assignments.data ?? []) {
    byMember.set(a.github_username, [...(byMember.get(a.github_username) ?? []), a])
  }
  const count = assignments.data?.length ?? 0

  return (
    <Step n={3} done={count > 0} title="Split the issues" id="split-h">
      {!team.target_repo ? (
        <p>Pick a project first, then split its open issues across the team.</p>
      ) : (
        <>
          <p>Each member gets an equal share of {team.target_repo}'s open issues. Members who know less of its stack get the beginner issues first.</p>
          {isOwner && (
            <form className="inline-form" onSubmit={(e) => { e.preventDefault(); count ? setConfirming(true) : split() }}>
              <label className="sr-only" htmlFor="per-member">Issues per member</label>
              <select className="select" id="per-member" value={perMember} onChange={(e) => setPerMember(e.target.value)}>
                {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} per member</option>)}
              </select>
              <button className="btn" type="submit" disabled={state.busy || confirming}>{count ? 'Split again' : 'Split issues'}</button>
            </form>
          )}
          {confirming && (
            <Confirm message={`This replaces the current ${count} assignments.`} action="Replace split"
              busy={state.busy} onConfirm={split} onCancel={() => setConfirming(false)} />
          )}
          {state.error && <p className="error-text" role="alert">{state.error}</p>}
          {assignments.loading ? (
            <Skeletons count={1} />
          ) : assignments.error ? (
            <ErrorState error={assignments.error} onRetry={assignments.reload} />
          ) : byMember.size === 0 ? (
            <p className="hint">{isOwner ? 'Nothing assigned yet.' : 'Nothing assigned yet. The team owner can split the issues.'}</p>
          ) : (
            <div className="split">
              {[...byMember].map(([username, items]) => (
                <div key={username}>
                  <h3>@{username} <span className="muted">· {items.length}</span></h3>
                  <ul className="list">
                    {items.map((a) => (
                      <li key={a.issue_id} className="card">
                        <Link className="card-title" to={`/issues/${a.issue_id}`}>{a.title} <span className="num">#{a.number}</span></Link>
                        <Labels labels={a.labels} />
                        {a.user_id === me && (
                          a.saved
                            ? <span className="saved-note"><CheckIcon size={14} />On your list</span>
                            : <button className="btn secondary small" onClick={() => save(a)}>Save to my list</button>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </Step>
  )
}

function Progress({ teamId, version }) {
  const saved = useLoad(() => api(`/teams/${teamId}/saved`), [teamId, version])
  const [tab, setTab] = useState('interested')
  if (saved.loading && !saved.data) return <Skeletons count={1} />
  if (saved.error) return <ErrorState error={saved.error} onRetry={saved.reload} />
  // The query returns only statuses someone has used; fill in the rest as empty columns.
  const byStatus = Object.fromEntries(saved.data.map((g) => [g.status, g.issues]))

  return (
    <section aria-labelledby="progress-h" style={{ display: 'grid', gap: 12 }}>
      <h2 id="progress-h" style={{ fontSize: 16 }}>Team progress</h2>
      {saved.data.length === 0 && (
        <p className="muted" style={{ fontSize: 14 }}>Nobody on the team has saved an issue yet. Issues members save, including assigned ones, show up here.</p>
      )}
      <div className="tabs" role="tablist" aria-label="Status">
        {STATUSES.map(([value, label]) => (
          <button key={value} role="tab" aria-selected={tab === value} onClick={() => setTab(value)}>
            {label} {byStatus[value]?.length ?? 0}
          </button>
        ))}
      </div>
      <div className="board">
        {STATUSES.map(([value, label]) => {
          const items = byStatus[value] ?? []
          return (
            <section key={value} className="column" data-active={tab === value} aria-label={label}>
              <h3><span>{label}</span><span>{items.length}</span></h3>
              {items.length ? (
                <ul className="list">
                  {items.map((it) => (
                    <li key={`${it.user_id}-${it.issue_id}`} className="card">
                      <span className="repo-line"><span className="name">{it.repo}</span></span>
                      <Link className="card-title" to={`/issues/${it.issue_id}`}>{it.title} <span className="num">#{it.number}</span></Link>
                      <span className="repo-line">@{it.github_username}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="empty-col">None yet</p>
              )}
            </section>
          )
        })}
      </div>
    </section>
  )
}

function DeleteTeam({ team, onDeleted }) {
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const [state, setState] = useState({ busy: false, error: null })
  const onSubmit = async (e) => {
    e.preventDefault()
    setState({ busy: true, error: null })
    try {
      await api(`/teams/${team.team_id}`, { method: 'DELETE' })
      onDeleted()
    } catch (err) {
      setState({ busy: false, error: err.message })
    }
  }
  return (
    <section className="section danger" aria-labelledby="del-team-h">
      <h2 id="del-team-h">Danger zone</h2>
      <div className="danger-row">
        <div>
          <strong>Delete this team</strong>
          <p>Removes the team and its member list for everyone. Members keep their own saved issues.</p>
        </div>
        {!open && <button className="btn destructive-outline" onClick={() => setOpen(true)}>Delete team</button>}
      </div>
      {open && (
        <form onSubmit={onSubmit} style={{ display: 'grid', gap: 12, maxWidth: 420 }}>
          <div className="field">
            <label htmlFor="confirm-team">Type <strong>{team.name}</strong> to confirm</label>
            <input className="input" id="confirm-team" required autoComplete="off" spellCheck={false}
              value={typed} onChange={(e) => setTyped(e.target.value)} />
          </div>
          {state.error && <p className="error-text" role="alert">{state.error}</p>}
          <div className="actions">
            <button className="btn destructive" type="submit" disabled={typed !== team.name || state.busy}>Delete team permanently</button>
            <button className="btn quiet" type="button" onClick={() => { setOpen(false); setTyped('') }}>Cancel</button>
          </div>
        </form>
      )}
    </section>
  )
}

export default function Team() {
  const { teamId } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const team = useLoad(() => api(`/teams/${teamId}`), [teamId])
  const assignments = useLoad(() => api(`/teams/${teamId}/assignments`), [teamId, team.data?.target_repo])
  const [boardVersion, setBoardVersion] = useState(0)

  if (team.loading && !team.data) return <Skeletons count={2} />
  if (team.error) return <ErrorState error={team.error} onRetry={team.reload} />
  const t = team.data
  const isOwner = t.members.some((m) => m.user_id === user.user_id && m.role === 'owner')

  return (
    <>
      <Link className="back btn quiet" to="/teams" style={{ marginBottom: 8 }}><ArrowLeftIcon size={16} />All teams</Link>
      <div className="page-head">
        <h1>{t.name}</h1>
      </div>
      <div className="teams">
        <Members team={t} me={user.user_id} isOwner={isOwner} onChanged={team.reload} onLeft={() => navigate('/teams')} />
        <Target team={t} isOwner={isOwner} assigned={assignments.data?.length ?? 0} onChanged={team.reload} />
        <Split team={t} me={user.user_id} isOwner={isOwner} assignments={assignments} onSaved={() => setBoardVersion((v) => v + 1)} />
        <Progress teamId={t.team_id} version={boardVersion} />
        {isOwner && <DeleteTeam team={t} onDeleted={() => navigate('/teams')} />}
      </div>
    </>
  )
}
