/* =========================================================
   Technician routes: knowledge base of past resolutions.
   Registered from server.js with:
     require('./technicianRoutes')(app, { pool, authenticateToken, authorizeRoles });
   ========================================================= */

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'not', 'with', 'this', 'that', 'from', 'are', 'was',
  'has', 'have', 'can', 'cant', 'won', 'its', 'but', 'you', 'all', 'any',
  'issue', 'problem', 'working', 'work', 'please', 'help'
]);

// "Laptop Wi-Fi not working" -> ['laptop']; short or common words are ignored.
function tokenize(query) {
  const tokens = [
    ...new Set(
      query
        .toLowerCase()
        .replace(/wi[\s-]?fi/g, 'wifi') // "Wi-Fi", "wi fi" and "wifi" are the same word
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3 && !STOP_WORDS.has(w))
    )
  ].slice(0, 6);

  // Non-Latin or very short queries: fall back to a literal match.
  if (!tokens.length && query.trim()) {
    return [query.trim().slice(0, 60).replace(/[\\%_]/g, '\\$&')];
  }
  return tokens;
}

module.exports = function registerTechnicianRoutes(
  app,
  { pool, authenticateToken, authorizeRoles }
) {
  /* ---------- KNOWLEDGE BASE ----------
     Resolved or closed tickets that have resolution notes, ranked by how many
     search words they match. Employee-confirmed fixes come first on ties.
     The ticket creator's identity is deliberately not returned. */
  app.get(
    '/api/knowledge',
    authenticateToken,
    authorizeRoles('TECHNICIAN', 'ADMIN'),
    async (req, res) => {
      try {
        const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 200) : '';
        const category =
          typeof req.query.category === 'string' && req.query.category
            ? req.query.category
            : null;
        const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
        const offset = Math.max(0, parseInt(req.query.offset, 10) || 0);

        const tokens = tokenize(q);
        const matchOne = '(t.title LIKE ? OR t.description LIKE ? OR t.resolution_notes LIKE ?)';
        const tokenParams = tokens.flatMap((w) => [`%${w}%`, `%${w}%`, `%${w}%`]);
        const score = tokens.map(() => matchOne).join(' + ');
        const anyMatch = tokens.map(() => matchOne).join(' OR ');

        const where = [
          "t.status IN ('RESOLVED', 'CLOSED')",
          't.resolution_notes IS NOT NULL',
          "TRIM(t.resolution_notes) <> ''"
        ];
        const whereParams = [];
        if (category) {
          where.push('c.category_name = ?');
          whereParams.push(category);
        }
        if (tokens.length) {
          where.push(`(${anyMatch})`);
          whereParams.push(...tokenParams);
        }

        const from = `FROM tickets t
          JOIN categories c ON c.category_id = t.category_id
          LEFT JOIN users u ON u.user_id = t.assigned_to
          WHERE ${where.join(' AND ')}`;

        const [items] = await pool.query(
          `SELECT
             t.ticket_id, t.title, t.description, t.priority, t.status,
             t.resolution_notes, t.created_at, t.resolved_at,
             c.category_name AS category,
             u.full_name AS technician_name
             ${tokens.length ? `, (${score}) AS relevance` : ''}
           ${from}
           ORDER BY ${tokens.length ? 'relevance DESC,' : ''}
                    (t.status = 'CLOSED') DESC, t.resolved_at DESC
           LIMIT ${limit} OFFSET ${offset}`,
          // score placeholders come first in the SQL, then the WHERE ones
          [...(tokens.length ? tokenParams : []), ...whereParams]
        );

        const [[{ total }]] = await pool.query(
          `SELECT COUNT(*) AS total ${from}`,
          whereParams
        );

        res.json({ items, total: Number(total) });
      } catch (error) {
        console.error('Knowledge base error:', error.message);
        res.status(500).json({ error: 'Unable to search the knowledge base' });
      }
    }
  );
};
