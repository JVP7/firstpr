-- Adding someone to a team becomes an invite they accept. accepted_at is NULL while the invite is
-- pending; existing members (and owners, who join on creation) count as accepted.

BEGIN;

ALTER TABLE team_members ADD COLUMN accepted_at TIMESTAMPTZ DEFAULT now();

COMMIT;
