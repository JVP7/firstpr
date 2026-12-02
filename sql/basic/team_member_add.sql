-- Example: team_id=1, user_id=2, role='member', accepted=false.
-- Expected: Add this user to an existing team as 'owner' or 'member'; accepted=false makes it a pending
-- invite (accepted_at NULL) that the user accepts with team_member_accept.
INSERT INTO team_members (team_id, user_id, role, accepted_at)
VALUES (:team_id, :user_id, :role, CASE WHEN CAST(:accepted AS boolean) THEN now() END)
ON CONFLICT (team_id, user_id) DO NOTHING
RETURNING team_id, user_id, role, accepted_at;
