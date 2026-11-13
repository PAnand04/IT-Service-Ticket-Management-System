/* =========================================================
   Admin routes: user management, activity feed, password change.
   Registered from server.js with:
     require('./adminRoutes')(app, { pool, authenticateToken, authorizeRoles });
   Requires the migration in database/admin_upgrade.sql.
   ========================================================= */
const bcrypt = require('bcryptjs');

const ROLES = ['EMPLOYEE', 'TECHNICIAN', 'ADMIN'];
const ACTIONS = [
  'TICKET_CREATED',
  'STATUS_CHANGED',
  'ASSIGNED_TO_CHANGED',
  'COMMENT_ADDED',
  'EMPLOYEE_RESOLUTION_CONFIRMATION'
];

const isEmail = (v) =>
  typeof v === 'string' &&
  v.trim().length <= 150 &&
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

const isName = (v) =>
  typeof v === 'string' && v.trim().length >= 2 && v.trim().length <= 100;

const isPassword = (v) =>
  typeof v === 'string' && v.length >= 8 && v.length <= 72; // bcrypt limit

module.exports = function registerAdminRoutes(
  app,
  { pool, authenticateToken, authorizeRoles }
) {
  const adminOnly = [authenticateToken, authorizeRoles('ADMIN')];

  // Replace a technician's specialisations (names -> category ids).
  async function setCategories(connection, userId, names) {
    const unique = [...new Set(names)];
    let ids = [];

    if (unique.length) {
      const [rows] = await connection.query(
        'SELECT category_id FROM categories WHERE category_name IN (?)',
        [unique]
      );
      if (rows.length !== unique.length) {
        const error = new Error('One or more categories are invalid');
        error.status = 400;
        throw error;
      }
      ids = rows.map((r) => r.category_id);
    }

    await connection.execute(
      'DELETE FROM technician_categories WHERE technician_id = ?',
      [userId]
    );
    for (const categoryId of ids) {
      await connection.execute(
        'INSERT INTO technician_categories (technician_id, category_id) VALUES (?, ?)',
        [userId, categoryId]
      );
    }
  }

  const validCategories = (v) =>
    Array.isArray(v) && v.every((c) => typeof c === 'string');

  /* ---------- LIST USERS ---------- */
  app.get('/api/users', ...adminOnly, async (req, res) => {
    try {
      const [users] = await pool.execute(
        `SELECT
           u.user_id, u.full_name, u.email, u.role, u.is_active, u.created_at,
           (SELECT GROUP_CONCAT(c.category_name ORDER BY c.category_name SEPARATOR ', ')
              FROM technician_categories tc
              JOIN categories c ON c.category_id = tc.category_id
             WHERE tc.technician_id = u.user_id) AS specialties,
           (SELECT COUNT(*) FROM tickets t
             WHERE t.created_by = u.user_id) AS tickets_created,
           (SELECT COUNT(*) FROM tickets t
             WHERE t.assigned_to = u.user_id
               AND t.status IN ('OPEN', 'ASSIGNED', 'IN_PROGRESS')) AS active_tickets,
           (SELECT COUNT(*) FROM tickets t
             WHERE t.assigned_to = u.user_id
               AND t.status IN ('RESOLVED', 'CLOSED')) AS resolved_tickets
         FROM users u
         ORDER BY u.full_name ASC`
      );
      res.json(
        users.map((u) => ({ ...u, is_active: Boolean(u.is_active) }))
      );
    } catch (error) {
      console.error('List users error:', error.message);
      res.status(500).json({ error: 'Unable to retrieve users' });
    }
  });

  /* ---------- CREATE USER ---------- */
  app.post('/api/users', ...adminOnly, async (req, res) => {
    const { full_name, email, role, password, categories = [] } = req.body || {};

    if (!isName(full_name)) {
      return res.status(400).json({ error: 'Enter a full name (2 to 100 characters)' });
    }
    if (!isEmail(email)) {
      return res.status(400).json({ error: 'Enter a valid email address' });
    }
    if (!ROLES.includes(role)) {
      return res.status(400).json({ error: 'Choose a valid role' });
    }
    if (!isPassword(password)) {
      return res.status(400).json({ error: 'Password must be 8 to 72 characters' });
    }
    if (!validCategories(categories)) {
      return res.status(400).json({ error: 'Categories must be a list of names' });
    }

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      const [existing] = await connection.execute(
        'SELECT user_id FROM users WHERE email = ? LIMIT 1 FOR UPDATE',
        [email.trim().toLowerCase()]
      );
      if (existing.length) {
        await connection.rollback();
        return res.status(409).json({ error: 'A user with this email already exists' });
      }

      const hash = await bcrypt.hash(password, 10);
      const [result] = await connection.execute(
        `INSERT INTO users (full_name, email, role, password_hash)
         VALUES (?, ?, ?, ?)`,
        [full_name.trim(), email.trim().toLowerCase(), role, hash]
      );

      if (role === 'TECHNICIAN' && categories.length) {
        await setCategories(connection, result.insertId, categories);
      }

      await connection.commit();
      res.status(201).json({ message: 'User created', userId: result.insertId });
    } catch (error) {
      try { await connection.rollback(); } catch (_) {}
      if (error.status) return res.status(error.status).json({ error: error.message });
      console.error('Create user error:', error.message);
      res.status(500).json({ error: 'Could not create user' });
    } finally {
      connection.release();
    }
  });

  /* ---------- UPDATE USER ---------- */
  app.patch('/api/users/:id', ...adminOnly, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) {
      return res.status(400).json({ error: 'Invalid user ID' });
    }

    const body = req.body || {};
    const connection = await pool.getConnection();

    try {
      await connection.beginTransaction();

      const [rows] = await connection.execute(
        'SELECT * FROM users WHERE user_id = ? FOR UPDATE',
        [id]
      );
      if (!rows.length) {
        await connection.rollback();
        return res.status(404).json({ error: 'User not found' });
      }

      const user = rows[0];
      const next = {
        full_name: user.full_name,
        email: user.email,
        role: user.role,
        is_active: Boolean(user.is_active)
      };

      if (body.full_name !== undefined) {
        if (!isName(body.full_name)) {
          await connection.rollback();
          return res.status(400).json({ error: 'Enter a full name (2 to 100 characters)' });
        }
        next.full_name = body.full_name.trim();
      }

      if (body.email !== undefined) {
        if (!isEmail(body.email)) {
          await connection.rollback();
          return res.status(400).json({ error: 'Enter a valid email address' });
        }
        const email = body.email.trim().toLowerCase();
        const [clash] = await connection.execute(
          'SELECT user_id FROM users WHERE email = ? AND user_id <> ? LIMIT 1',
          [email, id]
        );
        if (clash.length) {
          await connection.rollback();
          return res.status(409).json({ error: 'Another user already has this email' });
        }
        next.email = email;
      }

      if (body.role !== undefined) {
        if (!ROLES.includes(body.role)) {
          await connection.rollback();
          return res.status(400).json({ error: 'Choose a valid role' });
        }
        next.role = body.role;
      }

      if (body.is_active !== undefined) {
        if (typeof body.is_active !== 'boolean') {
          await connection.rollback();
          return res.status(400).json({ error: 'is_active must be true or false' });
        }
        next.is_active = body.is_active;
      }

      if (body.categories !== undefined && !validCategories(body.categories)) {
        await connection.rollback();
        return res.status(400).json({ error: 'Categories must be a list of names' });
      }

      // Admins cannot lock themselves out.
      if (
        id === Number(req.user.userId) &&
        (next.role !== user.role || next.is_active === false)
      ) {
        await connection.rollback();
        return res.status(400).json({
          error: 'You cannot change your own role or deactivate your own account.'
        });
      }

      // A technician with live tickets must be handed over first.
      const leavingTechnician =
        user.role === 'TECHNICIAN' &&
        (next.role !== 'TECHNICIAN' || !next.is_active);
      if (leavingTechnician) {
        const [[{ active }]] = await connection.execute(
          `SELECT COUNT(*) AS active FROM tickets
           WHERE assigned_to = ?
             AND status IN ('OPEN', 'ASSIGNED', 'IN_PROGRESS')`,
          [id]
        );
        if (Number(active) > 0) {
          await connection.rollback();
          return res.status(409).json({
            error: `This technician still has ${active} active ticket${Number(active) === 1 ? '' : 's'}. Reassign them first.`
          });
        }
      }

      let passwordHash = null;
      if (body.password !== undefined && body.password !== '') {
        if (!isPassword(body.password)) {
          await connection.rollback();
          return res.status(400).json({ error: 'Password must be 8 to 72 characters' });
        }
        passwordHash = await bcrypt.hash(body.password, 10);
      }

      await connection.execute(
        `UPDATE users
         SET full_name = ?, email = ?, role = ?, is_active = ?,
             password_hash = COALESCE(?, password_hash)
         WHERE user_id = ?`,
        [
          next.full_name,
          next.email,
          next.role,
          next.is_active ? 1 : 0,
          passwordHash,
          id
        ]
      );

      if (next.role !== 'TECHNICIAN') {
        if (user.role === 'TECHNICIAN') {
          await connection.execute(
            'DELETE FROM technician_categories WHERE technician_id = ?',
            [id]
          );
        }
      } else if (body.categories !== undefined) {
        await setCategories(connection, id, body.categories);
      }

      await connection.commit();
      res.json({ message: 'User updated', userId: id });
    } catch (error) {
      try { await connection.rollback(); } catch (_) {}
      if (error.status) return res.status(error.status).json({ error: error.message });
      console.error('Update user error:', error.message);
      res.status(500).json({ error: 'Could not update user' });
    } finally {
      connection.release();
    }
  });

  /* ---------- ACTIVITY FEED ---------- */
  app.get('/api/activity', ...adminOnly, async (req, res) => {
    try {
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 40));
      const offset = Math.max(0, parseInt(req.query.offset, 10) || 0);
      const type = ACTIONS.includes(req.query.type) ? req.query.type : null;

      const where = type ? 'WHERE h.action = ?' : '';
      const params = type ? [type] : [];

      const [items] = await pool.query(
        `SELECT
           h.history_id, h.ticket_id, h.action, h.old_value, h.new_value,
           h.created_at,
           u.full_name AS actor_name, u.role AS actor_role,
           t.title AS ticket_title
         FROM ticket_history h
         JOIN users u ON u.user_id = h.changed_by
         LEFT JOIN tickets t ON t.ticket_id = h.ticket_id
         ${where}
         ORDER BY h.created_at DESC, h.history_id DESC
         LIMIT ${limit} OFFSET ${offset}`,
        params
      );

      const [[filtered]] = await pool.query(
        `SELECT COUNT(*) AS total FROM ticket_history h ${where}`,
        params
      );

      const [[summary]] = await pool.query(
        `SELECT
           COUNT(*) AS total,
           COALESCE(SUM(created_at >= CURDATE()), 0) AS today,
           COUNT(DISTINCT CASE WHEN created_at >= NOW() - INTERVAL 7 DAY
                               THEN changed_by END) AS active_people,
           COALESCE(SUM(action = 'EMPLOYEE_RESOLUTION_CONFIRMATION'
                        AND new_value = 'IN_PROGRESS'), 0) AS fixes_rejected
         FROM ticket_history`
      );

      res.json({
        items,
        total: Number(filtered.total),
        summary: {
          total: Number(summary.total),
          today: Number(summary.today),
          active_people: Number(summary.active_people),
          fixes_rejected: Number(summary.fixes_rejected)
        }
      });
    } catch (error) {
      console.error('Activity error:', error.message);
      res.status(500).json({ error: 'Unable to load activity' });
    }
  });

  /* ---------- CHANGE OWN PASSWORD (any signed-in role) ---------- */
  app.post('/api/auth/change-password', authenticateToken, async (req, res) => {
    try {
      const { current_password, new_password } = req.body || {};

      if (typeof current_password !== 'string' || !current_password) {
        return res.status(400).json({ error: 'Enter your current password' });
      }
      if (!isPassword(new_password)) {
        return res.status(400).json({ error: 'New password must be 8 to 72 characters' });
      }
      if (new_password === current_password) {
        return res.status(400).json({ error: 'Choose a password different from the current one' });
      }

      const [rows] = await pool.execute(
        'SELECT password_hash FROM users WHERE user_id = ?',
        [req.user.userId]
      );
      if (!rows.length || !(await bcrypt.compare(current_password, rows[0].password_hash))) {
        return res.status(400).json({ error: 'Current password is incorrect' });
      }

      const hash = await bcrypt.hash(new_password, 10);
      await pool.execute('UPDATE users SET password_hash = ? WHERE user_id = ?', [
        hash,
        req.user.userId
      ]);

      res.json({ message: 'Password updated' });
    } catch (error) {
      console.error('Change password error:', error.message);
      res.status(500).json({ error: 'Could not update password' });
    }
  });
};
