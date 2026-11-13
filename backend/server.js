
require('dotenv').config();

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const express = require('express');
const cors = require('cors');
const mysql = require('mysql2/promise');


const app = express();

app.use(cors({ origin: 'http://localhost:5173' }));
app.use(express.json());



const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10
});


async function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Please log in to access this resource'
    });
  }

  const token = authHeader.slice(7);
  let decoded;

  try {
    decoded = jwt.verify(
      token,
      process.env.JWT_SECRET,
      { algorithms: ['HS256'] }
    );
  } catch (error) {
    return res.status(401).json({
      error: 'Invalid or expired login session'
    });
  }

  try {
    // Re-check the account on every request so deactivated users and
    // role changes take effect immediately instead of when the token expires.
    const [rows] = await pool.execute(
      'SELECT role, is_active FROM users WHERE user_id = ? LIMIT 1',
      [decoded.userId]
    );

    if (!rows.length || !rows[0].is_active) {
      return res.status(401).json({
        error: 'Your account is no longer active'
      });
    }

    req.user = {
      userId: decoded.userId,
      role: rows[0].role
    };

    next();
  } catch (error) {
    console.error('Auth check error:', error.message);
    return res.status(500).json({
      error: 'Unable to verify your session. Has the database migration been run?'
    });
  }
}

function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: 'You do not have permission to perform this action'
      });
    }

    next();
  };
}


app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      !email.trim() ||
      !password
    ) {
      return res.status(400).json({
        error: 'Email and password are required'
      });
    }

    if (!process.env.JWT_SECRET) {
      console.error('JWT_SECRET is missing from .env');
      return res.status(500).json({
        error: 'Server authentication is not configured'
      });
    }

    const [users] = await pool.execute(
      `SELECT user_id, full_name, email, role, password_hash, is_active
       FROM users
       WHERE email = ?
       LIMIT 1`,
      [email.trim()]
    );

    if (
      users.length === 0 ||
      !users[0].password_hash ||
      !(await bcrypt.compare(password, users[0].password_hash))
    ) {
      return res.status(401).json({
        error: 'Invalid email or password'
      });
    }

    const user = users[0];

    if (!user.is_active) {
      return res.status(403).json({
        error: 'This account has been deactivated. Please contact an administrator.'
      });
    }

    const token = jwt.sign(
      {
        userId: user.user_id,
        role: user.role
      },
      process.env.JWT_SECRET,
      {
        expiresIn: '4h',
        algorithm: 'HS256'
      }
    );

    res.json({
      message: 'Login successful',
      token,
      user: {
        id: user.user_id,
        name: user.full_name,
        email: user.email,
        role: user.role
      }
    });
  } catch (error) {
    console.error('Login error:', error.message);
    res.status(500).json({
      error: 'Unable to log in at this time'
    });
  }
});


app.get('/api/health', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT VERSION() AS version');
    res.json({
      message: 'Backend and database connected',
      databaseVersion: rows[0].version
    });
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ error: 'Database connection failed' });
  }
});


/* GET TICKETS
   Admin: all tickets
   Employee: tickets created by them
   Technician: tickets assigned to them
*/
app.get('/api/tickets', authenticateToken, async (req, res) => {
  try {
    let sql = `
      SELECT t.ticket_id, t.title, t.description,
             c.category_name AS category,
             t.priority, t.status, t.created_by, t.assigned_to,
             creator.full_name AS creator_name,
             technician.full_name AS technician_name,
             t.resolution_notes, t.employee_confirmed,
             t.created_at, t.updated_at, t.resolved_at
      FROM tickets t
      JOIN categories c ON c.category_id = t.category_id
      JOIN users creator ON creator.user_id = t.created_by
      LEFT JOIN users technician ON technician.user_id = t.assigned_to
    `;

    const params = [];

    if (req.user.role === 'EMPLOYEE') {
      sql += ' WHERE t.created_by = ?';
      params.push(req.user.userId);
    } else if (req.user.role === 'TECHNICIAN') {
      sql += ' WHERE t.assigned_to = ?';
      params.push(req.user.userId);
    } else if (req.user.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Access denied' });
    }

    sql += ' ORDER BY t.created_at DESC';

    const [rows] = await pool.execute(sql, params);
    res.json(rows);
  } catch (error) {
    console.error('Get tickets error:', error.message);
    res.status(500).json({ error: 'Could not retrieve tickets' });
  }
});


/* CREATE TICKET — employees only
   Automatically assigns a category-qualified technician with fewer than 5 active tickets.
   If all qualified technicians are at capacity, the ticket is created as OPEN and unassigned
   so it is not lost; an administrator can assign it when capacity becomes available.
*/
app.post(
  '/api/tickets',
  authenticateToken,
  authorizeRoles('EMPLOYEE'),
  async (req, res) => {
    const connection = await pool.getConnection();

    try {
      const { title, description, category, priority } = req.body;

      if (
        typeof title !== 'string' || !title.trim() ||
        typeof description !== 'string' || !description.trim() ||
        typeof category !== 'string' ||
        !['LOW', 'MEDIUM', 'HIGH', 'URGENT'].includes(priority)
      ) {
        return res.status(400).json({
          error: 'Please provide valid ticket details'
        });
      }

      const [categories] = await connection.execute(
        'SELECT category_id FROM categories WHERE category_name = ?',
        [category]
      );

      if (!categories.length) {
        return res.status(400).json({ error: 'Invalid category' });
      }

      await connection.beginTransaction();
      const categoryId = categories[0].category_id;

      // Lock matching technician rows so simultaneous ticket submissions cannot
      // knowingly allocate more than five active tickets to the same technician.
      const [eligibleTechnicians] = await connection.execute(
        `SELECT u.user_id, u.full_name
         FROM users u
         INNER JOIN technician_categories tc ON tc.technician_id = u.user_id
         WHERE u.role = 'TECHNICIAN' AND tc.category_id = ?
         ORDER BY u.user_id
         FOR UPDATE`,
        [categoryId]
      );

      let assignedTo = null;
      let lowestWorkload = Infinity;

      for (const technician of eligibleTechnicians) {
        const [workloadRows] = await connection.execute(
          `SELECT COUNT(*) AS active_count
           FROM tickets
           WHERE assigned_to = ?
             AND status IN ('OPEN', 'ASSIGNED', 'IN_PROGRESS')`,
          [technician.user_id]
        );
        const activeCount = Number(workloadRows[0].active_count);

        if (activeCount < 5 && activeCount < lowestWorkload) {
          assignedTo = technician.user_id;
          lowestWorkload = activeCount;
        }
      }

      const initialStatus = assignedTo === null ? 'OPEN' : 'ASSIGNED';
      const [result] = await connection.execute(
        `INSERT INTO tickets
         (title, description, category_id, priority, status, created_by, assigned_to)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          title.trim(),
          description.trim(),
          categoryId,
          priority,
          initialStatus,
          req.user.userId,
          assignedTo
        ]
      );

      await connection.execute(
        `INSERT INTO ticket_history
         (ticket_id, changed_by, action, new_value)
         VALUES (?, ?, ?, ?)`,
        [result.insertId, req.user.userId, 'TICKET_CREATED', initialStatus]
      );

      if (assignedTo !== null) {
        await connection.execute(
          `INSERT INTO ticket_history
           (ticket_id, changed_by, action, old_value, new_value)
           VALUES (?, ?, ?, ?, ?)`,
          [result.insertId, req.user.userId, 'ASSIGNED_TO_CHANGED', null, String(assignedTo)]
        );
      }

      await connection.commit();
      res.status(201).json({
        message: assignedTo === null
          ? 'Ticket created, but no qualified technician currently has capacity. An administrator can assign it later.'
          : 'Ticket created and automatically assigned successfully.',
        ticketId: result.insertId,
        assignedTo,
        status: initialStatus
      });
    } catch (error) {
      await connection.rollback();
      console.error('Create ticket error:', error.message);
      if (error.code === 'ER_NO_SUCH_TABLE') {
        return res.status(500).json({
          error: 'Technician specializations are not configured yet. Run the technician_categories SQL setup first.'
        });
      }
      res.status(500).json({ error: 'Could not create ticket' });
    } finally {
      connection.release();
    }
  }
);

/* UPDATE TICKET
   Admin: assign/unassign technicians and manage ticket status,
          but cannot close tickets directly.
   Technician: update status/resolution of assigned tickets,
               but cannot close tickets directly.
*/
app.patch('/api/tickets/:id', authenticateToken, async (req, res) => {
  const ticketId = Number(req.params.id);

  if (!Number.isInteger(ticketId) || ticketId < 1) {
    return res.status(400).json({ error: 'Invalid ticket ID' });
  }

  const { status, assigned_to, resolution_notes } = req.body;
  const role = req.user.role;

  if (!['ADMIN', 'TECHNICIAN'].includes(role)) {
    return res.status(403).json({ error: 'Access denied' });
  }

  const allowedStatuses = [
    'OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'
  ];

  if (status !== undefined && !allowedStatuses.includes(status)) {
    return res.status(400).json({ error: 'Invalid status' });
  }

  // Closing requires confirmation from the employee who created the ticket.
  if (status === 'CLOSED') {
    return res.status(400).json({
      error: 'The employee must confirm the resolution before this ticket can be closed.'
    });
  }

  if (role === 'TECHNICIAN' && assigned_to !== undefined) {
    return res.status(403).json({
      error: 'Technicians cannot assign tickets'
    });
  }

  if (
    resolution_notes !== undefined &&
    typeof resolution_notes !== 'string'
  ) {
    return res.status(400).json({
      error: 'Resolution notes must be text'
    });
  }

  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [tickets] = await connection.execute(
      'SELECT * FROM tickets WHERE ticket_id = ? FOR UPDATE',
      [ticketId]
    );

    if (!tickets.length) {
      await connection.rollback();
      return res.status(404).json({ error: 'Ticket not found' });
    }

    const ticket = tickets[0];

    // Closed tickets are permanently read-only.
    if (ticket.status === 'CLOSED') {
      await connection.rollback();
      return res.status(403).json({
        error: 'Closed tickets cannot be modified or reopened.'
      });
    }

    if (
      role === 'TECHNICIAN' &&
      Number(ticket.assigned_to) !== Number(req.user.userId)
    ) {
      await connection.rollback();
      return res.status(403).json({
        error: 'You can only update tickets assigned to you'
      });
    }

    let newAssignee = ticket.assigned_to;
    let newStatus = status ?? ticket.status;

    // Admin assignment and specialization validation.
    if (role === 'ADMIN' && assigned_to !== undefined) {
      if (assigned_to === null || assigned_to === '') {
        newAssignee = null;
      } else {
        const technicianId = Number(assigned_to);

        if (!Number.isInteger(technicianId) || technicianId < 1) {
          await connection.rollback();
          return res.status(400).json({
            error: 'Invalid technician ID'
          });
        }

        const [technicians] = await connection.execute(
          `SELECT user_id FROM users
           WHERE user_id = ? AND role = 'TECHNICIAN'
           FOR UPDATE`,
          [technicianId]
        );

        if (!technicians.length) {
          await connection.rollback();
          return res.status(400).json({
            error: 'Invalid technician'
          });
        }

        const [specializations] = await connection.execute(
          `SELECT 1
           FROM technician_categories
           WHERE technician_id = ?
             AND category_id = ?
           LIMIT 1`,
          [technicianId, ticket.category_id]
        );

        if (!specializations.length) {
          await connection.rollback();
          return res.status(400).json({
            error: 'This technician is not qualified to handle this ticket category.'
          });
        }

        newAssignee = technicianId;
      }
    }

    // Enforce the maximum of five active tickets per technician.
    if (
      newAssignee !== null &&
      ['OPEN', 'ASSIGNED', 'IN_PROGRESS'].includes(newStatus) &&
      (
        Number(newAssignee) !== Number(ticket.assigned_to) ||
        !['OPEN', 'ASSIGNED', 'IN_PROGRESS'].includes(ticket.status)
      )
    ) {
      const [targetTechnicians] = await connection.execute(
        `SELECT user_id FROM users
         WHERE user_id = ? AND role = 'TECHNICIAN'
         FOR UPDATE`,
        [newAssignee]
      );

      if (!targetTechnicians.length) {
        await connection.rollback();
        return res.status(400).json({ error: 'Invalid technician' });
      }

      const [capacityRows] = await connection.execute(
        `SELECT COUNT(*) AS active_count
         FROM tickets
         WHERE assigned_to = ?
           AND status IN ('OPEN', 'ASSIGNED', 'IN_PROGRESS')
           AND ticket_id <> ?`,
        [newAssignee, ticketId]
      );

      if (Number(capacityRows[0].active_count) >= 5) {
        await connection.rollback();
        return res.status(409).json({
          error: 'This technician already has 5 active tickets. Choose another technician or wait until an active ticket is resolved or closed.'
        });
      }
    }

    if (newAssignee !== null && newStatus === 'OPEN') {
      newStatus = 'ASSIGNED';
    }

    if (newStatus === 'ASSIGNED' && newAssignee === null) {
      await connection.rollback();
      return res.status(400).json({
        error: 'Assign a technician before setting status to ASSIGNED'
      });
    }

    // Resolution notes are required when a technician resolves a ticket.
    if (
      role === 'TECHNICIAN' &&
      newStatus === 'RESOLVED' &&
      !(
        typeof resolution_notes === 'string' &&
        resolution_notes.trim()
      ) &&
      !(
        typeof ticket.resolution_notes === 'string' &&
        ticket.resolution_notes.trim()
      )
    ) {
      await connection.rollback();
      return res.status(400).json({
        error: 'Add resolution notes before resolving the ticket'
      });
    }

    if (newStatus !== ticket.status) {
      await connection.execute(
        `INSERT INTO ticket_history
         (ticket_id, changed_by, action, old_value, new_value)
         VALUES (?, ?, ?, ?, ?)`,
        [
          ticketId,
          req.user.userId,
          'STATUS_CHANGED',
          ticket.status,
          newStatus
        ]
      );
    }

    if (newAssignee !== ticket.assigned_to) {
      await connection.execute(
        `INSERT INTO ticket_history
         (ticket_id, changed_by, action, old_value, new_value)
         VALUES (?, ?, ?, ?, ?)`,
        [
          ticketId,
          req.user.userId,
          'ASSIGNED_TO_CHANGED',
          ticket.assigned_to === null
            ? null
            : String(ticket.assigned_to),
          newAssignee === null ? null : String(newAssignee)
        ]
      );
    }

    const resolvedAt =
      newStatus === 'RESOLVED'
        ? (ticket.status === 'RESOLVED' && ticket.resolved_at
            ? ticket.resolved_at
            : new Date())
        : null;

    const newNotes =
      resolution_notes === undefined
        ? ticket.resolution_notes
        : resolution_notes.trim() || null;

    // A fresh resolution needs a fresh employee response.
    const employeeConfirmed =
      newStatus === 'RESOLVED' ? null : null;

    await connection.execute(
      `UPDATE tickets
       SET status = ?,
           assigned_to = ?,
           resolution_notes = ?,
           resolved_at = ?,
           employee_confirmed = ?
       WHERE ticket_id = ?`,
      [
        newStatus,
        newAssignee,
        newNotes,
        resolvedAt,
        employeeConfirmed,
        ticketId
      ]
    );

    await connection.commit();

    res.json({
      message: 'Ticket updated successfully',
      ticketId,
      status: newStatus
    });
  } catch (error) {
    try {
      await connection.rollback();
    } catch (_) {}

    console.error('Update ticket error:', error.message);
    res.status(500).json({ error: 'Could not update ticket' });
  } finally {
    connection.release();
  }
});

/* EMPLOYEE CONFIRMS OR REJECTS A TICKET RESOLUTION */
app.patch(
  '/api/tickets/:id/confirmation',
  authenticateToken,
  authorizeRoles('EMPLOYEE'),
  async (req, res) => {
    const ticketId = Number(req.params.id);
    const { confirmed } = req.body;

    if (!Number.isInteger(ticketId) || ticketId < 1) {
      return res.status(400).json({ error: 'Invalid ticket ID' });
    }

    if (typeof confirmed !== 'boolean') {
      return res.status(400).json({
        error: 'Please choose Yes or No'
      });
    }

    const connection = await pool.getConnection();

    try {
      await connection.beginTransaction();

      const [tickets] = await connection.execute(
        'SELECT * FROM tickets WHERE ticket_id = ? FOR UPDATE',
        [ticketId]
      );

      if (!tickets.length) {
        await connection.rollback();
        return res.status(404).json({ error: 'Ticket not found' });
      }

      const ticket = tickets[0];

      // Only the employee who created the ticket can respond.
      if (Number(ticket.created_by) !== Number(req.user.userId)) {
        await connection.rollback();
        return res.status(403).json({
          error: 'You can only confirm tickets that you created'
        });
      }

      if (ticket.status !== 'RESOLVED') {
        await connection.rollback();
        return res.status(400).json({
          error: 'Only resolved tickets can be confirmed'
        });
      }

      const confirmation = confirmed ? 'YES' : 'NO';
      const newStatus = confirmed ? 'CLOSED' : 'IN_PROGRESS';

      await connection.execute(
        `UPDATE tickets
         SET employee_confirmed = ?,
             status = ?,
             resolved_at = ?
         WHERE ticket_id = ?`,
        [
          confirmation,
          newStatus,
          confirmed ? ticket.resolved_at : null,
          ticketId
        ]
      );

      await connection.execute(
        `INSERT INTO ticket_history
         (ticket_id, changed_by, action, old_value, new_value)
         VALUES (?, ?, ?, ?, ?)`,
        [
          ticketId,
          req.user.userId,
          'EMPLOYEE_RESOLUTION_CONFIRMATION',
          'RESOLVED',
          newStatus
        ]
      );

      await connection.commit();

      res.json({
        message: confirmed
          ? 'Resolution confirmed. Ticket closed successfully.'
          : 'Resolution rejected. Ticket has been reopened for further work.',
        ticketId,
        employee_confirmed: confirmation,
        status: newStatus
      });
    } catch (error) {
      try {
        await connection.rollback();
      } catch (_) {}

      console.error('Employee confirmation error:', error.message);
      res.status(500).json({
        error: 'Could not submit resolution confirmation'
      });
    } finally {
      connection.release();
    }
  }
);

const PORT = Number(process.env.PORT || 5000);


/* ---------- TICKET ACCESS HELPER ---------- */

async function getAccessibleTicket(ticketId, user) {
  let sql = `
    SELECT ticket_id, created_by, assigned_to
    FROM tickets
    WHERE ticket_id = ?
  `;
  const params = [ticketId];

  if (user.role === 'EMPLOYEE') {
    sql += ' AND created_by = ?';
    params.push(user.userId);
  } else if (user.role === 'TECHNICIAN') {
    sql += ' AND assigned_to = ?';
    params.push(user.userId);
  } else if (user.role !== 'ADMIN') {
    return null;
  }

  const [rows] = await pool.execute(sql, params);
  return rows[0] || null;
}

/* ---------- GET TICKET COMMENTS ---------- */

app.get(
  '/api/tickets/:id/comments',
  authenticateToken,
  async (req, res) => {
    try {
      const ticketId = Number(req.params.id);

      if (!Number.isInteger(ticketId) || ticketId < 1) {
        return res.status(400).json({ error: 'Invalid ticket ID' });
      }

      const ticket = await getAccessibleTicket(ticketId, req.user);

      if (!ticket) {
        return res.status(404).json({
          error: 'Ticket not found or access denied'
        });
      }

      const [comments] = await pool.execute(
        `SELECT
           c.comment_id,
           c.ticket_id,
           c.comment_text,
           c.created_at,
           u.user_id,
           u.full_name,
           u.role
         FROM ticket_comments c
         JOIN users u ON c.user_id = u.user_id
         WHERE c.ticket_id = ?
         ORDER BY c.created_at ASC`,
        [ticketId]
      );

      res.json(comments);
    } catch (error) {
      console.error('Get comments error:', error.message);
      res.status(500).json({ error: 'Unable to retrieve comments' });
    }
  }
);

/* ---------- ADD A TICKET COMMENT ---------- */

app.post(
  '/api/tickets/:id/comments',
  authenticateToken,
  async (req, res) => {
    const connection = await pool.getConnection();

    try {
      const ticketId = Number(req.params.id);
      const { comment_text } = req.body;

      if (!Number.isInteger(ticketId) || ticketId < 1) {
        return res.status(400).json({ error: 'Invalid ticket ID' });
      }

      if (
        typeof comment_text !== 'string' ||
        !comment_text.trim() ||
        comment_text.trim().length > 5000
      ) {
        return res.status(400).json({
          error: 'Comment must contain 1–5000 characters'
        });
      }

      const ticket = await getAccessibleTicket(ticketId, req.user);

      if (!ticket) {
        return res.status(404).json({
          error: 'Ticket not found or access denied'
        });
      }

      await connection.beginTransaction();

      const [result] = await connection.execute(
        `INSERT INTO ticket_comments
           (ticket_id, user_id, comment_text)
         VALUES (?, ?, ?)`,
        [ticketId, req.user.userId, comment_text.trim()]
      );

      await connection.execute(
        `INSERT INTO ticket_history
           (ticket_id, changed_by, action, old_value, new_value)
         VALUES (?, ?, ?, ?, ?)`,
        [
          ticketId,
          req.user.userId,
          'COMMENT_ADDED',
          null,
          'Comment added'
        ]
      );

      await connection.commit();

      res.status(201).json({
        message: 'Comment added successfully',
        commentId: result.insertId
      });
    } catch (error) {
      await connection.rollback();
      console.error('Add comment error:', error.message);
      res.status(500).json({ error: 'Unable to add comment' });
    } finally {
      connection.release();
    }
  }
);

/* ---------- GET TICKET HISTORY ---------- */

app.get(
  '/api/tickets/:id/history',
  authenticateToken,
  async (req, res) => {
    try {
      const ticketId = Number(req.params.id);

      if (!Number.isInteger(ticketId) || ticketId < 1) {
        return res.status(400).json({ error: 'Invalid ticket ID' });
      }

      const ticket = await getAccessibleTicket(ticketId, req.user);

      if (!ticket) {
        return res.status(404).json({
          error: 'Ticket not found or access denied'
        });
      }

      const [history] = await pool.execute(
        `SELECT
           h.history_id,
           h.ticket_id,
           h.action,
           h.old_value,
           h.new_value,
           h.created_at,
           u.full_name,
           u.role
         FROM ticket_history h
         JOIN users u ON h.changed_by = u.user_id
         WHERE h.ticket_id = ?
         ORDER BY h.created_at DESC, h.history_id DESC`,
        [ticketId]
      );

      res.json(history);
    } catch (error) {
      console.error('Get ticket history error:', error.message);
      res.status(500).json({ error: 'Unable to retrieve ticket history' });
    }
  }
);


/* ---------- GET TECHNICIANS ---------- */

app.get(
  '/api/technicians',
  authenticateToken,
  authorizeRoles('ADMIN'),
  async (req, res) => {
    try {
      const [technicians] = await pool.execute(
        `SELECT
           u.user_id,
           u.full_name,
           u.email,
           COALESCE(GROUP_CONCAT(DISTINCT c.category_name ORDER BY c.category_name SEPARATOR ', '), 'Not configured') AS specialties,
           (SELECT COUNT(*) FROM tickets t
            WHERE t.assigned_to = u.user_id
              AND t.status IN ('OPEN', 'ASSIGNED', 'IN_PROGRESS')) AS active_tickets
         FROM users u
         LEFT JOIN technician_categories tc ON tc.technician_id = u.user_id
         LEFT JOIN categories c ON c.category_id = tc.category_id
         WHERE u.role = 'TECHNICIAN'
         GROUP BY u.user_id, u.full_name, u.email
         ORDER BY u.full_name ASC`
      );

      res.json(technicians);
    } catch (error) {
      console.error('Get technicians error:', error.message);
      res.status(500).json({
        error: 'Unable to retrieve technicians'
      });
    }
  }
);


/* ---------- ADMIN ANALYTICS ---------- */

app.get(
  '/api/analytics',
  authenticateToken,
  authorizeRoles('ADMIN'),
  async (req, res) => {
    try {
      const [statusRows] = await pool.execute(
        `SELECT status, COUNT(*) AS total
         FROM tickets
         GROUP BY status`
      );

      const [priorityRows] = await pool.execute(
        `SELECT priority, COUNT(*) AS total
         FROM tickets
         GROUP BY priority`
      );

      const [workloadRows] = await pool.execute(
        `SELECT
           u.full_name,
           COUNT(t.ticket_id) AS total
         FROM users u
         LEFT JOIN tickets t
           ON t.assigned_to = u.user_id
         WHERE u.role = 'TECHNICIAN'
         GROUP BY u.user_id, u.full_name
         ORDER BY total DESC, u.full_name ASC`
      );
      
      const [categoryRows] = await pool.execute(
        `SELECT
        c.category_name,
        COUNT(t.ticket_id) AS total
        FROM categories c
        LEFT JOIN tickets t
        ON t.category_id = c.category_id
        GROUP BY c.category_id, c.category_name
        ORDER BY total DESC, c.category_name ASC`
    );

      const [summaryRows] = await pool.execute(
        `SELECT
           COUNT(*) AS total_tickets,
           COALESCE(SUM(status = 'OPEN'), 0) AS open_tickets,
           COALESCE(SUM(status = 'IN_PROGRESS'), 0)
             AS in_progress_tickets,
           COALESCE(SUM(status = 'RESOLVED'), 0)
             AS resolved_tickets,
           COALESCE(SUM(status = 'CLOSED'), 0)
             AS closed_tickets
         FROM tickets`
      );

      res.json({
        summary: summaryRows[0],
        byStatus: statusRows,
        byPriority: priorityRows,
        byCategory: categoryRows,
        technicianWorkload: workloadRows
      });
    } catch (error) {
      console.error('Analytics error:', error.message);
      res.status(500).json({
        error: 'Unable to load analytics'
      });
    }
  }
);


require('./adminRoutes')(app, { pool, authenticateToken, authorizeRoles });
require('./technicianRoutes')(app, { pool, authenticateToken, authorizeRoles });
require('./employeeRoutes')(app, { pool, authenticateToken, authorizeRoles });


app.listen(PORT, () => {
  console.log(`Backend running at http://localhost:${PORT}`);
});