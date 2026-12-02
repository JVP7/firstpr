import psycopg
from fastapi import APIRouter, Depends, HTTPException, Query

from api.auth import current_user
from api.db import get_conn, like_prefix, run_file
from api.models import TeamIn, TeamMemberIn, TeamSplitIn, TeamTargetIn

router = APIRouter(prefix="/teams", tags=["teams"])


def _role(conn, team_id, user_id, pending_ok=False):
    row = conn.execute("SELECT role, accepted_at FROM team_members WHERE team_id = %s AND user_id = %s",
                       (team_id, user_id)).fetchone()
    # Someone with an unanswered invite sees the invite on their Teams page, not the team itself.
    if row is None or (row["accepted_at"] is None and not pending_ok):
        raise HTTPException(404, "Team not found")
    return row["role"]


def _require_owner(conn, team_id, user_id):
    if _role(conn, team_id, user_id) != "owner":
        raise HTTPException(403, "Only team owners can do that")


@router.get("")
def my_teams(user=Depends(current_user), conn=Depends(get_conn)):
    return conn.execute(
        "SELECT t.team_id, t.name, t.target_repo_id, r.full_name AS target_repo, tm.role, "
        "       tm.accepted_at IS NOT NULL AS accepted, "
        "       (SELECT count(*) FROM team_members x WHERE x.team_id = t.team_id AND x.accepted_at IS NOT NULL) "
        "           AS member_count, "
        "       (SELECT count(*) FROM issue_assignments a WHERE a.team_id = t.team_id AND a.user_id = tm.user_id) "
        "           AS assigned_to_me, "
        "       (SELECT u.github_username FROM team_members o JOIN users u ON u.user_id = o.user_id "
        "        WHERE o.team_id = t.team_id AND o.role = 'owner' ORDER BY o.accepted_at LIMIT 1) AS owner "
        "FROM team_members tm JOIN teams t ON t.team_id = tm.team_id "
        "LEFT JOIN repos r ON r.repo_id = t.target_repo_id "
        "WHERE tm.user_id = %s ORDER BY t.name", (user["user_id"],)).fetchall()


@router.post("", status_code=201)
def create_team(body: TeamIn, user=Depends(current_user), conn=Depends(get_conn)):
    try:
        [team] = run_file(conn, "basic/team_insert", name=body.name, created_by=user["user_id"],
                          target_repo_id=body.target_repo_id)
    except psycopg.errors.ForeignKeyViolation:
        raise HTTPException(404, "Unknown target repo")
    run_file(conn, "basic/team_member_add", team_id=team["team_id"], user_id=user["user_id"], role="owner",
             accepted=True)
    return team


@router.get("/{team_id}")
def team_detail(team_id: int, user=Depends(current_user), conn=Depends(get_conn)):
    _role(conn, team_id, user["user_id"])
    team = conn.execute("SELECT t.team_id, t.name, t.created_by, t.target_repo_id, r.full_name AS target_repo "
                        "FROM teams t LEFT JOIN repos r ON r.repo_id = t.target_repo_id WHERE t.team_id = %s",
                        (team_id,)).fetchone()
    team["members"] = conn.execute(
        "SELECT u.user_id, u.github_username, tm.role, tm.accepted_at IS NOT NULL AS accepted FROM team_members tm "
        "JOIN users u ON u.user_id = tm.user_id WHERE tm.team_id = %s ORDER BY u.github_username",
        (team_id,)).fetchall()
    return team


@router.delete("/{team_id}", status_code=204)
def delete_team(team_id: int, user=Depends(current_user), conn=Depends(get_conn)):
    _require_owner(conn, team_id, user["user_id"])
    run_file(conn, "basic/team_delete", team_id=team_id)


@router.post("/{team_id}/members", status_code=201)
def add_member(team_id: int, body: TeamMemberIn, user=Depends(current_user), conn=Depends(get_conn)):
    _require_owner(conn, team_id, user["user_id"])
    member = conn.execute("SELECT user_id FROM users WHERE lower(github_username) = lower(%s)",
                          (body.github_username,)).fetchone()
    if member is None:
        raise HTTPException(404, "No Starpull user with that GitHub username")
    # An invite, not a membership: the team board shows members' saved issues, so they must say yes first.
    rows = run_file(conn, "basic/team_member_add", team_id=team_id, user_id=member["user_id"], role=body.role,
                    accepted=False)
    if not rows:
        raise HTTPException(409, "Already on the team or invited")
    return rows[0]


@router.get("/{team_id}/invite-suggestions")
def invite_suggestions(team_id: int, q: str = Query(min_length=2, max_length=39), user=Depends(current_user),
                       conn=Depends(get_conn)):
    _require_owner(conn, team_id, user["user_id"])
    pattern = like_prefix(q)
    # Prefix matches only, five at most, for team owners: enough to finish a name without listing every user.
    return conn.execute(
        "SELECT github_username FROM users u WHERE github_username ILIKE %s AND NOT EXISTS "
        "(SELECT 1 FROM team_members tm WHERE tm.team_id = %s AND tm.user_id = u.user_id) "
        "ORDER BY length(github_username), github_username LIMIT 5", (pattern, team_id)).fetchall()


@router.post("/{team_id}/accept")
def accept_invite(team_id: int, user=Depends(current_user), conn=Depends(get_conn)):
    rows = run_file(conn, "basic/team_member_accept", team_id=team_id, user_id=user["user_id"])
    if not rows:
        raise HTTPException(404, "No pending invite to this team")
    return rows[0]


@router.delete("/{team_id}/members/{user_id}", status_code=204)
def remove_member(team_id: int, user_id: int, user=Depends(current_user), conn=Depends(get_conn)):
    if user_id != user["user_id"]:
        _require_owner(conn, team_id, user["user_id"])
    elif _role(conn, team_id, user_id, pending_ok=True) == "owner":
        # A team must keep an owner; the owner deletes the team instead.
        raise HTTPException(409, "Owners can't leave a team. Delete it instead.")
    if not run_file(conn, "basic/team_member_remove", team_id=team_id, user_id=user_id):
        raise HTTPException(404, "Not a member")


@router.get("/{team_id}/saved")
def team_saved(team_id: int, user=Depends(current_user), conn=Depends(get_conn)):
    _role(conn, team_id, user["user_id"])
    return run_file(conn, "advanced/team_saved_issues", team_id=team_id)


@router.get("/{team_id}/suggested-repos")
def suggested_repos(team_id: int, user=Depends(current_user), conn=Depends(get_conn)):
    _role(conn, team_id, user["user_id"])
    return run_file(conn, "advanced/team_repo_suggestions", team_id=team_id, limit=8)


@router.put("/{team_id}/target")
def set_target(team_id: int, body: TeamTargetIn, user=Depends(current_user), conn=Depends(get_conn)):
    _require_owner(conn, team_id, user["user_id"])
    repo_id = None
    if body.full_name:
        repo = conn.execute("SELECT repo_id FROM repos WHERE lower(full_name) = lower(%s)", (body.full_name,)).fetchone()
        if repo is None:
            raise HTTPException(404, "Starpull doesn't track that repo yet")
        repo_id = repo["repo_id"]
    # Assignments belong to the old target, so a new target starts clean.
    run_file(conn, "basic/team_assignments_clear", team_id=team_id)
    [team] = run_file(conn, "basic/team_set_target", team_id=team_id, target_repo_id=repo_id)
    return team


@router.post("/{team_id}/split")
def split_issues(team_id: int, body: TeamSplitIn, user=Depends(current_user), conn=Depends(get_conn)):
    _require_owner(conn, team_id, user["user_id"])
    if conn.execute("SELECT target_repo_id FROM teams WHERE team_id = %s", (team_id,)).fetchone()["target_repo_id"] is None:
        raise HTTPException(409, "Pick a target repo first")
    run_file(conn, "basic/team_assignments_clear", team_id=team_id)
    run_file(conn, "advanced/team_issue_split", team_id=team_id, per_member=body.per_member)
    return run_file(conn, "advanced/team_assignments", team_id=team_id)


@router.get("/{team_id}/assignments")
def team_assignments(team_id: int, user=Depends(current_user), conn=Depends(get_conn)):
    _role(conn, team_id, user["user_id"])
    return run_file(conn, "advanced/team_assignments", team_id=team_id)
