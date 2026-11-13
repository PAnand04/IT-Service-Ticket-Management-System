/* =========================================================
   Employee routes: updates feed for the employee's own tickets.
   Registered from server.js with:
     require('./employeeRoutes')(app, { pool, authenticateToken, authorizeRoles });
   No new tables: it reads the existing ticket_history.
   ========================================================= */

module.exports = function registerEmployeeRoutes(
  app,
  { pool, authenticateToken, authorizeRoles }
) {
  /* ---------- UPDATES ----------
     Everything that happened to tickets the employee raised, that they did
     not do themselves. Assignment events are always included, because the
     automatic assignment at creation is logged under the employee's own ID
     but is still news ("your ticket was assigned to ..."). */
  app.get(
    '/api/updates',
    authenticateToken,
    authorizeRoles('EMPLOYEE'),
    async (req, res) => {
      try {
        const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));

        const [items] = await pool.query(
          `SELECT
             h.history_id, h.ticket_id, h.action, h.old_value, h.new_value,
             h.created_at,
             actor.full_name AS actor_name, actor.role AS actor_role,
             t.title AS ticket_title, t.status AS ticket_status,
             assignee.full_name AS assignee_name
           FROM ticket_history h
           JOIN tickets t ON t.ticket_id = h.ticket_id
           JOIN users actor ON actor.user_id = h.changed_by
           LEFT JOIN users assignee
             ON h.action = 'ASSIGNED_TO_CHANGED'
            AND h.new_value REGEXP '^[0-9]+$'
            AND assignee.user_id = CAST(h.new_value AS UNSIGNED)
           WHERE t.created_by = ?
             AND (h.changed_by <> ? OR h.action = 'ASSIGNED_TO_CHANGED')
           ORDER BY h.created_at DESC, h.history_id DESC
           LIMIT ${limit}`,
          [req.user.userId, req.user.userId]
        );

        res.json({ items });
      } catch (error) {
        console.error('Updates error:', error.message);
        res.status(500).json({ error: 'Unable to load your updates' });
      }
    }
  );
};
