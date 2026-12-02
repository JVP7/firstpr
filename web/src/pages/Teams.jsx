import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { PeopleIcon } from '@primer/octicons-react'
import { api } from '../api'
import { useAuth } from '../auth'
import { useLoad } from '../useLoad'
import { Empty, ErrorState, Skeletons } from '../components'

function CreateTeam() {
  const navigate = useNavigate()
  const [state, setState] = useState({ busy: false, error: null })
  const onSubmit = async (e) => {
    e.preventDefault()
    setState({ busy: true, error: null })
    try {
      const team = await api('/teams', { method: 'POST', body: { name: new FormData(e.currentTarget).get('name').trim() } })
      navigate(`/teams/${team.team_id}`)
    } catch (err) {
      setState({ busy: false, error: err.message })
    }
  }
  return (
    <section className="section" aria-labelledby="new-team-h">
      <h2 id="new-team-h">New team</h2>
      <form className="inline-form" onSubmit={onSubmit}>
        <label className="sr-only" htmlFor="team-name">Team name</label>
        <input className="input" id="team-name" name="name" required maxLength={100} placeholder="e.g. CS 461 group" autoComplete="off" />
        <button className="btn secondary" type="submit" disabled={state.busy}>Create team</button>
      </form>
      {state.error && <p className="error-text" role="alert">{state.error}</p>}
    </section>
  )
}

function Invites({ invites, me, onAnswered }) {
  const navigate = useNavigate()
  const [error, setError] = useState(null)
  const answer = async (invite, accept) => {
    setError(null)
    try {
      if (accept) {
        await api(`/teams/${invite.team_id}/accept`, { method: 'POST' })
        navigate(`/teams/${invite.team_id}`)
      } else {
        await api(`/teams/${invite.team_id}/members/${me}`, { method: 'DELETE' })
        onAnswered()
      }
    } catch (err) {
      setError(err.message)
    }
  }
  return (
    <section className="section" aria-labelledby="invites-h">
      <h2 id="invites-h">Invites</h2>
      <p className="hint">Once you join, teammates see the issues you save.</p>
      <ul className="members">
        {invites.map((i) => (
          <li key={i.team_id}>
            <span><strong>@{i.owner}</strong> invited you to <strong>{i.name}</strong></span>
            <span className="invite-actions">
              <button className="btn small" onClick={() => answer(i, true)}>Join</button>
              <button className="btn quiet small" onClick={() => answer(i, false)}>Decline</button>
            </span>
          </li>
        ))}
      </ul>
      {error && <p className="error-text" role="alert">{error}</p>}
    </section>
  )
}

export default function Teams() {
  const { user } = useAuth()
  const teams = useLoad(() => api('/teams'), [])
  const invites = teams.data?.filter((t) => !t.accepted) ?? []
  const joined = teams.data?.filter((t) => t.accepted) ?? []
  return (
    <>
      <div className="page-head">
        <h1>Teams</h1>
        <p>Contribute with friends or classmates and see everyone's saved issues on one board.</p>
      </div>
      <div className="teams">
        {invites.length > 0 && <Invites invites={invites} me={user.user_id} onAnswered={teams.reload} />}
        <CreateTeam />
        {teams.loading && !teams.data ? (
          <Skeletons count={2} />
        ) : teams.error ? (
          <ErrorState error={teams.error} onRetry={teams.reload} />
        ) : joined.length === 0 ? (
          <Empty title="No teams yet">
            <p>Create one above, then invite teammates by their GitHub username once they've signed up.</p>
          </Empty>
        ) : (
          <ul className="list">
            {joined.map((t) => (
              <li key={t.team_id} className="card">
                <Link className="card-title" to={`/teams/${t.team_id}`}>{t.name}</Link>
                <span className="repo-line">
                  <PeopleIcon size={14} />
                  {t.member_count} {t.member_count === 1 ? 'member' : 'members'} · {t.role === 'owner' ? 'Owner' : 'Member'}
                </span>
                <span className="repo-line">
                  {t.target_repo
                    ? <>Working on <span className="name">{t.target_repo}</span>{t.assigned_to_me > 0 && ` · ${t.assigned_to_me} assigned to you`}</>
                    : 'No project picked yet'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  )
}
