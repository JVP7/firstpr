-- Example: team_id=1, user_id=2.
-- Expected: Accept a pending invite; returns nothing when there is no pending invite.
UPDATE team_members
SET accepted_at = now()
WHERE team_id = :team_id AND user_id = :user_id AND accepted_at IS NULL
RETURNING team_id, user_id, role, accepted_at;
