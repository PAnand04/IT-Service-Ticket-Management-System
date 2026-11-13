import { useMemo, useState } from 'react';
import Icon from '../Icons';
import { Kpi, Empty, PriorityPill, StatusPill, Pill } from '../ui';
import {
  C,
  CAPACITY,
  ACTIVE_STATUSES,
  PRIORITY_RANK,
  slaInfo,
  formatDuration,
  timeAgo,
} from '../theme';

const SORTS = {
  deadline: 'Sort: SLA deadline',
  priority: 'Sort: priority',
  oldest: 'Sort: oldest first',
};

export default function QueuePage({ tickets, onChangeStatus, onOpen, onFindFixes }) {
  const [sort, setSort] = useState('deadline');
  const [filter, setFilter] = useState('ALL');

  const active = useMemo(() => tickets.filter((t) => ACTIVE_STATUSES.includes(t.status)), [tickets]);
  const awaiting = useMemo(
    () =>
      tickets
        .filter((t) => t.status === 'RESOLVED')
        .sort((a, b) => new Date(b.resolved_at) - new Date(a.resolved_at)),
    [tickets]
  );

  const atRisk = active.filter((t) => slaInfo(t).state !== 'ok').length;
  const inProgress = active.filter((t) => t.status === 'IN_PROGRESS').length;

  const rows = useMemo(() => {
    const list = active.filter((t) =>
      filter === 'ALL' ? true : filter === 'ASSIGNED' ? t.status !== 'IN_PROGRESS' : t.status === filter
    );
    const byDeadline = (a, b) => slaInfo(a).left - slaInfo(b).left;
    return [...list].sort((a, b) =>
      sort === 'priority'
        ? PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority] || byDeadline(a, b)
        : sort === 'oldest'
          ? new Date(a.created_at) - new Date(b.created_at)
          : byDeadline(a, b)
    );
  }, [active, filter, sort]);

  const slaPill = (ticket) => {
    const s = slaInfo(ticket);
    if (s.state === 'overdue') return <Pill color={C.coral}>Overdue by {formatDuration(s.left)}</Pill>;
    if (s.state === 'risk') return <Pill color={C.amber}>{formatDuration(s.left)} left</Pill>;
    return <Pill color={C.jade}>{formatDuration(s.left)} left</Pill>;
  };

  return (
    <>
      <section className="kpi-row">
        <Kpi label="Active tickets" value={`${active.length} / ${CAPACITY}`} hint="Your capacity is 5 at a time" color={C.teal} />
        <Kpi label="In progress" value={inProgress} hint="You have started these" color={C.cyan} />
        <Kpi label="Overdue or at risk" value={atRisk} hint="Past, or in the last 25% of, the SLA" color={C.coral} />
        <Kpi label="Awaiting employee" value={awaiting.length} hint="Resolved, not yet confirmed" color={C.jade} />
      </section>

      <section className="panel">
        <header className="panel-head">
          <div>
            <h2>Work queue</h2>
            <p>Start with the top row. Tickets closest to missing their SLA come first.</p>
          </div>
        </header>

        <div className="toolbar queue-toolbar">
          <div className="chips" role="group" aria-label="Status">
            {[
              ['ALL', 'All', active.length],
              ['ASSIGNED', 'Not started', active.filter((t) => t.status !== 'IN_PROGRESS').length],
              ['IN_PROGRESS', 'In progress', inProgress],
            ].map(([k, label, n]) => (
              <button
                key={k}
                type="button"
                className={filter === k ? 'on' : ''}
                onClick={() => setFilter(k)}
              >
                {label}
                <b>{n}</b>
              </button>
            ))}
          </div>
          <select aria-label="Sort queue" value={sort} onChange={(e) => setSort(e.target.value)}>
            {Object.entries(SORTS).map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </select>
        </div>

        {rows.length === 0 ? (
          <Empty
            title={active.length ? 'Nothing matches this filter' : 'Your queue is empty'}
            text={active.length ? 'Try the All chip.' : 'New tickets assigned to you will appear here.'}
          />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Ticket</th>
                  <th>Issue</th>
                  <th>Priority</th>
                  <th>SLA</th>
                  <th>Status</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {rows.map((ticket) => (
                  <tr key={ticket.ticket_id}>
                    <td><span className="id-chip">#{ticket.ticket_id}</span></td>
                    <td>
                      <button type="button" className="row-title" onClick={() => onOpen(ticket)}>
                        {ticket.title}
                      </button>
                      <small className="table-sub">{ticket.category}, raised {timeAgo(ticket.created_at)}</small>
                    </td>
                    <td><PriorityPill priority={ticket.priority} /></td>
                    <td>{slaPill(ticket)}</td>
                    <td><StatusPill status={ticket.status} /></td>
                    <td className="actions">
                      {ticket.status === 'IN_PROGRESS' ? (
                        <button type="button" className="primary-button small" onClick={() => onChangeStatus(ticket, 'RESOLVED')}>
                          <Icon name="check" size={14} /> Resolve
                        </button>
                      ) : (
                        <button type="button" className="primary-button small" onClick={() => onChangeStatus(ticket, 'IN_PROGRESS')}>
                          <Icon name="play" size={14} /> Start
                        </button>
                      )}
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Find similar fixes for ticket ${ticket.ticket_id}`}
                        title="Find similar past fixes"
                        onClick={() => onFindFixes(ticket)}
                      >
                        <Icon name="book" size={16} />
                      </button>
                      <button type="button" className="ghost-button small" onClick={() => onOpen(ticket)}>
                        Details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {awaiting.length > 0 && (
        <section className="panel queue-followup">
          <header className="panel-head">
            <div>
              <h2>Waiting for the employee</h2>
              <p>You resolved these. They close once the employee confirms the fix.</p>
            </div>
          </header>
          <div className="table-wrap">
            <table className="data-table">
              <tbody>
                {awaiting.map((ticket) => (
                  <tr key={ticket.ticket_id}>
                    <td><span className="id-chip">#{ticket.ticket_id}</span></td>
                    <td>
                      <button type="button" className="row-title" onClick={() => onOpen(ticket)}>{ticket.title}</button>
                      <small className="table-sub">{ticket.category}</small>
                    </td>
                    <td className="when">Resolved {timeAgo(ticket.resolved_at)}</td>
                    <td className="note-preview">{ticket.resolution_notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
