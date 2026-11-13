import { useMemo, useState } from 'react';
import Icon from '../Icons';
import { Kpi, Empty, PriorityPill, Pill, specsOf } from '../ui';
import { C, CAPACITY, ACTIVE_STATUSES, PRIORITY_RANK, DAY, timeAgo } from '../theme';

export default function UnassignedPage({ tickets, technicians, apiRequest, onOpen, onDone }) {
  const [choice, setChoice] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  const waiting = useMemo(
    () =>
      tickets
        .filter((t) => t.assigned_to == null && ACTIVE_STATUSES.includes(t.status))
        .sort(
          (a, b) =>
            PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority] ||
            new Date(a.created_at) - new Date(b.created_at)
        ),
    [tickets]
  );

  const load = (t) => Number(t.active_tickets || 0);
  const qualifiedFor = (ticket) => technicians.filter((t) => specsOf(t).includes(ticket.category));
  const bestFor = (ticket, loads) =>
    qualifiedFor(ticket)
      .filter((t) => loads[t.user_id] < CAPACITY)
      .sort((a, b) => loads[a.user_id] - loads[b.user_id] || a.full_name.localeCompare(b.full_name))[0];

  const baseLoads = Object.fromEntries(technicians.map((t) => [t.user_id, load(t)]));
  const freeSlots = technicians.reduce((s, t) => s + Math.max(0, CAPACITY - load(t)), 0);
  const urgent = waiting.filter((t) => ['URGENT', 'HIGH'].includes(t.priority)).length;
  const oldest = waiting.length
    ? timeAgo(waiting.reduce((a, b) => (new Date(a.created_at) < new Date(b.created_at) ? a : b)).created_at)
    : '—';
  const assignable = waiting.filter((t) => bestFor(t, baseLoads)).length;

  async function assign(ticket, techId) {
    setBusyId(ticket.ticket_id);
    try {
      await apiRequest(`/tickets/${ticket.ticket_id}`, {
        method: 'PATCH',
        body: JSON.stringify({ assigned_to: Number(techId) }),
      });
      await onDone('success', `Ticket #${ticket.ticket_id} assigned.`);
    } catch (err) {
      await onDone('error', err.message);
    } finally {
      setBusyId(null);
    }
  }

  // Most urgent first, always to the least-loaded qualified technician.
  async function autoAssignAll() {
    setBulkBusy(true);
    const loads = { ...baseLoads };
    let ok = 0;
    let skipped = 0;
    for (const ticket of waiting) {
      const tech = bestFor(ticket, loads);
      if (!tech) {
        skipped += 1;
        continue;
      }
      try {
        await apiRequest(`/tickets/${ticket.ticket_id}`, {
          method: 'PATCH',
          body: JSON.stringify({ assigned_to: tech.user_id }),
        });
        loads[tech.user_id] += 1;
        ok += 1;
      } catch {
        skipped += 1;
      }
    }
    await onDone(
      ok ? 'success' : 'error',
      ok
        ? `Assigned ${ok} ticket${ok === 1 ? '' : 's'}${skipped ? `, ${skipped} could not be assigned` : ''}.`
        : 'No ticket could be assigned. Check specialisations and capacity.'
    );
    setBulkBusy(false);
  }

  return (
    <>
      <section className="kpi-row">
        <Kpi label="Waiting for an owner" value={waiting.length} hint="Active tickets with no technician" color={C.coral} />
        <Kpi label="High or urgent" value={urgent} hint="Assign these first" color={C.amber} />
        <Kpi label="Longest wait" value={oldest} hint="Oldest unassigned ticket" color={C.violet} />
        <Kpi label="Free capacity" value={freeSlots} hint={`Open slots across ${technicians.length} technicians`} color={C.jade} />
      </section>

      <section className="panel">
        <header className="panel-head">
          <div>
            <h2>Unassigned queue</h2>
            <p>Sorted by priority, then by how long each ticket has waited.</p>
          </div>
          <button
            type="button"
            className="primary-button"
            disabled={!assignable || bulkBusy}
            onClick={autoAssignAll}
          >
            <Icon name="spark" size={16} />
            {bulkBusy ? 'Assigning…' : `Auto-assign ${assignable || ''}`.trim()}
          </button>
        </header>

        {waiting.length === 0 ? (
          <Empty title="The queue is clear" text="Every active ticket has a technician. New ones will appear here." />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Ticket</th>
                  <th>Issue</th>
                  <th>Priority</th>
                  <th>Waiting</th>
                  <th>Assign to</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {waiting.map((ticket) => {
                  const qualified = qualifiedFor(ticket);
                  const best = bestFor(ticket, baseLoads);
                  const selected = choice[ticket.ticket_id] ?? best?.user_id ?? '';
                  const age = (Date.now() - new Date(ticket.created_at).getTime()) / DAY;
                  const hint = !qualified.length
                    ? `No technician covers ${ticket.category}. Add the skill under Users.`
                    : !best
                      ? 'All qualified technicians are at capacity.'
                      : null;
                  return (
                    <tr key={ticket.ticket_id}>
                      <td><span className="id-chip">#{ticket.ticket_id}</span></td>
                      <td>
                        <button type="button" className="row-title" onClick={() => onOpen(ticket)}>
                          {ticket.title}
                        </button>
                        <small className="table-sub">{ticket.category}</small>
                      </td>
                      <td><PriorityPill priority={ticket.priority} /></td>
                      <td>
                        <Pill color={age >= 3 ? C.coral : age >= 1 ? C.amber : C.slate}>
                          {timeAgo(ticket.created_at).replace(' ago', '')}
                        </Pill>
                      </td>
                      <td>
                        <select
                          className="plain-select"
                          aria-label={`Technician for ticket ${ticket.ticket_id}`}
                          value={selected}
                          disabled={!qualified.length}
                          onChange={(e) => setChoice({ ...choice, [ticket.ticket_id]: e.target.value })}
                        >
                          <option value="" disabled>
                            {qualified.length ? 'Choose a technician' : 'No qualified technician'}
                          </option>
                          {qualified.map((t) => (
                            <option key={t.user_id} value={t.user_id} disabled={load(t) >= CAPACITY}>
                              {t.full_name} ({load(t)}/{CAPACITY}){load(t) >= CAPACITY ? ', full' : ''}
                            </option>
                          ))}
                        </select>
                        {hint && <small className="table-sub warn">{hint}</small>}
                      </td>
                      <td className="actions">
                        <button
                          type="button"
                          className="primary-button small"
                          disabled={!selected || busyId === ticket.ticket_id}
                          onClick={() => assign(ticket, selected)}
                        >
                          {busyId === ticket.ticket_id ? 'Assigning…' : 'Assign'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
