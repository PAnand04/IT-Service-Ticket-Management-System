import { useMemo, useState } from 'react';
import Icon from '../Icons';
import { Kpi, Empty, Pill, PriorityPill } from '../ui';
import { C, DONE_STATUSES, formatHours, hoursBetween, timeAgo } from '../theme';

export default function ConfirmPage({ tickets, onConfirm, onOpen }) {
  const [busyId, setBusyId] = useState(null);

  const awaiting = useMemo(
    () =>
      tickets
        .filter((t) => t.status === 'RESOLVED')
        .sort((a, b) => new Date(a.resolved_at) - new Date(b.resolved_at)),
    [tickets]
  );
  const closed = tickets.filter((t) => t.status === 'CLOSED').length;
  const done = tickets.filter((t) => t.resolved_at && DONE_STATUSES.includes(t.status));
  const avg = done.length ? done.reduce((s, t) => s + hoursBetween(t.created_at, t.resolved_at), 0) / done.length : null;

  async function answer(ticket, confirmed) {
    setBusyId(ticket.ticket_id);
    await onConfirm(ticket, confirmed);
    setBusyId(null);
  }

  return (
    <>
      <section className="kpi-row">
        <Kpi label="Waiting for you" value={awaiting.length} hint="Fixes to confirm" color={C.jade} />
        <Kpi label="Longest wait" value={awaiting.length ? timeAgo(awaiting[0].resolved_at).replace(' ago', '') : '—'} hint="Since the fix was reported" color={C.amber} />
        <Kpi label="Closed" value={closed} hint="Fixes you confirmed" color={C.slate} />
        <Kpi label="Avg. time to fix" value={formatHours(avg)} hint="Across your tickets" color={C.teal} />
      </section>

      <section className="panel">
        <header className="panel-head">
          <div>
            <h2>Is it really fixed?</h2>
            <p>Read what the technician did, then tell us. If it is not fixed, the ticket goes straight back to them.</p>
          </div>
        </header>

        {awaiting.length === 0 ? (
          <Empty title="You are all caught up" text="When a technician finishes a ticket, it appears here for you to confirm." />
        ) : (
          <ul className="confirm-list">
            {awaiting.map((ticket) => (
              <li key={ticket.ticket_id} className="confirm-card">
                <div className="confirm-top">
                  <div>
                    <span className="id-chip">#{ticket.ticket_id}</span>
                    <button type="button" className="row-title big" onClick={() => onOpen(ticket)}>
                      {ticket.title}
                    </button>
                  </div>
                  <div className="kb-pills">
                    <Pill color={C.teal}>{ticket.category}</Pill>
                    <PriorityPill priority={ticket.priority} />
                  </div>
                </div>

                <div className="kb-fix">
                  <small>
                    What {ticket.technician_name || 'the technician'} did, {timeAgo(ticket.resolved_at)}
                  </small>
                  <p>{ticket.resolution_notes || 'No notes were recorded.'}</p>
                </div>

                <div className="confirm-actions">
                  <button type="button" className="primary-button" disabled={busyId === ticket.ticket_id} onClick={() => answer(ticket, true)}>
                    <Icon name="check" size={16} /> Yes, it is fixed
                  </button>
                  <button type="button" className="ghost-button" disabled={busyId === ticket.ticket_id} onClick={() => answer(ticket, false)}>
                    No, it is still broken
                  </button>
                  <button type="button" className="ghost-button" onClick={() => onOpen(ticket)}>
                    View conversation
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
