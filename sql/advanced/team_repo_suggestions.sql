-- Example: team_id=1, limit=8.
-- Expected: Tracked projects ranked for the whole team: Jaccard overlap between the packages any accepted
-- member uses and each project's packages, skipping members' own repos and projects with no open,
-- unassigned issues. Each row carries the open and beginner-labeled issue counts shown in the picker.
WITH team_pkgs AS (
    SELECT ud.package_id
    FROM team_members tm JOIN user_dependencies ud ON ud.user_id = tm.user_id
    WHERE tm.team_id = :team_id AND tm.accepted_at IS NOT NULL
    UNION
    SELECT us.package_id
    FROM team_members tm JOIN user_skills us ON us.user_id = tm.user_id
    WHERE tm.team_id = :team_id AND tm.accepted_at IS NOT NULL
),
overlap AS (
    SELECT rd.repo_id, COUNT(*) AS shared
    FROM repo_dependencies rd JOIN team_pkgs tp ON tp.package_id = rd.package_id
    GROUP BY rd.repo_id
),
scored AS (
    SELECT o.repo_id, o.shared,
           o.shared::numeric / ((SELECT COUNT(*) FROM repo_dependencies x WHERE x.repo_id = o.repo_id)
                                + (SELECT COUNT(*) FROM team_pkgs) - o.shared) AS jaccard
    FROM overlap o
    WHERE NOT EXISTS (
        SELECT 1 FROM team_members tm JOIN user_repos ur ON ur.user_id = tm.user_id
        WHERE tm.team_id = :team_id AND ur.repo_id = o.repo_id
    )
)
SELECT r.full_name, r.primary_language, s.shared AS shared_packages,
       COUNT(*) AS open_issues,
       COUNT(*) FILTER (WHERE EXISTS (
           SELECT 1 FROM issue_labels il JOIN labels l ON l.label_id = il.label_id
           WHERE il.issue_id = i.issue_id
             AND l.name ~* 'good.?first|first.?timer|beginner|newcomer|starter|\measy\M')) AS beginner_issues
FROM scored s
JOIN repos r ON r.repo_id = s.repo_id AND NOT r.is_archived
JOIN issues i ON i.repo_id = r.repo_id AND i.state = 'open' AND NOT i.is_assigned
GROUP BY r.repo_id, r.full_name, r.primary_language, s.shared, s.jaccard
ORDER BY s.jaccard DESC, r.full_name
LIMIT :limit;
