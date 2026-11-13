USE it_support_ticket_db;

ALTER TABLE users
ADD COLUMN password_hash VARCHAR(255) NULL;

DESCRIBE users;

SELECT email, role,
       CASE
         WHEN password_hash IS NOT NULL THEN 'HASH SAVED'
         ELSE 'MISSING'
       END AS password_status
FROM users;

SELECT ticket_id, title, created_by, assigned_to, status
FROM tickets
ORDER BY ticket_id;

UPDATE tickets
SET assigned_to = NULL,
    status = 'OPEN'
WHERE ticket_id = 2;

UPDATE users
SET full_name = 'Employee'
WHERE user_id = 1;

UPDATE users
SET full_name = 'Technician'
WHERE user_id = 2;

UPDATE users
SET full_name = 'Administrator'
WHERE user_id = 3;

SELECT user_id, full_name, email, role
FROM users
ORDER BY role, user_id;

SELECT*FROM users;
SELECT*FROM categories;
SELECT*FROM tickets;
SELECT*FROM ticket_comments;
SELECT*FROM ticket_history;