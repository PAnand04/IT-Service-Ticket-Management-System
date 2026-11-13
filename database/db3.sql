USE it_support_ticket_db;

CREATE TABLE technician_categories (
    technician_id INT NOT NULL,
    category_id INT NOT NULL,

    PRIMARY KEY (technician_id, category_id),

    CONSTRAINT fk_technician_categories_user
        FOREIGN KEY (technician_id)
        REFERENCES users(user_id)
        ON DELETE CASCADE,

    CONSTRAINT fk_technician_categories_category
        FOREIGN KEY (category_id)
        REFERENCES categories(category_id)
        ON DELETE CASCADE
);

SELECT * FROM technician_categories;

INSERT IGNORE INTO technician_categories (technician_id, category_id)
SELECT 2, category_id FROM categories
WHERE category_name IN ('Hardware', 'Software');

INSERT IGNORE INTO technician_categories (technician_id, category_id)
SELECT 7, category_id FROM categories
WHERE category_name IN ('Network', 'Account Access');

INSERT IGNORE INTO technician_categories (technician_id, category_id)
SELECT 8, category_id FROM categories
WHERE category_name IN ('Hardware', 'Network', 'Other');

SELECT u.user_id, u.full_name, c.category_name
FROM technician_categories tc
JOIN users u ON u.user_id = tc.technician_id
JOIN categories c ON c.category_id = tc.category_id
ORDER BY u.user_id, c.category_name;

DESCRIBE tickets;

SHOW COLUMNS FROM tickets;

ALTER TABLE tickets
ADD COLUMN employee_confirmed
ENUM('YES', 'NO')
DEFAULT NULL;

SELECT ticket_id, status, employee_confirmed
FROM tickets
WHERE ticket_id = 6;

SELECT ticket_id, title, status, employee_confirmed
FROM tickets
ORDER BY ticket_id DESC;

