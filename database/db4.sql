USE it_support_ticket_db;

SELECT*FROM tickets;
SELECT*FROM categories;

SELECT status, COUNT(*) AS total
FROM tickets
GROUP BY status;

SELECT priority, COUNT(*) AS total
FROM tickets
GROUP BY priority;

SELECT c.category_name, COUNT(t.ticket_id) AS total
FROM categories c
LEFT JOIN tickets t ON t.category_id = c.category_id
GROUP BY c.category_id, c.category_name
ORDER BY total DESC, c.category_name ASC;

SELECT COUNT(*) AS total_tickets,
       COALESCE(SUM(status = 'OPEN'), 0)        AS open_tickets,
       COALESCE(SUM(status = 'IN_PROGRESS'), 0) AS in_progress_tickets,
       COALESCE(SUM(status = 'RESOLVED'), 0)    AS resolved_tickets,
       COALESCE(SUM(status = 'CLOSED'), 0)      AS closed_tickets
FROM tickets;

SELECT u.full_name, COUNT(t.ticket_id) AS total
FROM users u
LEFT JOIN tickets t ON t.assigned_to = u.user_id
WHERE u.role = 'TECHNICIAN'
GROUP BY u.user_id, u.full_name
ORDER BY total DESC, u.full_name ASC;

SELECT t.ticket_id, t.title, c.category_name AS category,
       t.priority, t.status,
       creator.full_name    AS creator_name,
       technician.full_name AS technician_name,
       t.created_at, t.resolved_at
FROM tickets t
JOIN categories c ON c.category_id = t.category_id
JOIN users creator ON creator.user_id = t.created_by
LEFT JOIN users technician ON technician.user_id = t.assigned_to
ORDER BY t.created_at DESC;

SELECT t.ticket_id, t.title, c.category_name AS category,
       t.priority, t.status,
       creator.full_name    AS creator_name,
       technician.full_name AS technician_name,
       t.created_at, t.resolved_at
FROM tickets t
JOIN categories c ON c.category_id = t.category_id
JOIN users creator ON creator.user_id = t.created_by
LEFT JOIN users technician ON technician.user_id = t.assigned_to
WHERE t.created_by = 2
ORDER BY t.created_at DESC;

SELECT ticket_id, title, priority, created_at
FROM tickets
WHERE assigned_to IS NULL
  AND status = 'in_progress'
ORDER BY created_at ASC;

SELECT u.user_id, u.full_name
FROM users u
INNER JOIN technician_categories tc ON tc.technician_id = u.user_id
WHERE u.role = 'TECHNICIAN'
  AND tc.category_id = 1
ORDER BY u.user_id;

SELECT COUNT(*) AS active_count
FROM tickets
WHERE assigned_to = 7
  AND status IN ('OPEN', 'ASSIGNED', 'IN_PROGRESS');
  

SELECT ticket_id, title, resolved_at
FROM tickets
WHERE status = 'RESOLVED'
  AND employee_confirmed IS NULL;
  
SELECT c.comment_id, c.comment_text, c.created_at,
       u.full_name, u.role
FROM ticket_comments c
JOIN users u ON c.user_id = u.user_id
WHERE c.ticket_id = 3
ORDER BY c.created_at ASC;

SELECT h.action, h.old_value, h.new_value, h.created_at,
       u.full_name, u.role
FROM ticket_history h
JOIN users u ON h.changed_by = u.user_id
WHERE h.ticket_id = 3
ORDER BY h.created_at DESC, h.history_id DESC;

UPDATE tickets
SET employee_confirmed = 'yes',   -- 'YES' or 'NO'
    status = 'in_progress'               -- 'CLOSED' or 'IN_PROGRESS'
WHERE ticket_id = 5;
