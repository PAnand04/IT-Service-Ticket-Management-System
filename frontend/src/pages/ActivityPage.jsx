import { useCallback, useEffect, useMemo, useState } from 'react';
import Icon from '../Icons';
import { Kpi, Empty, Avatar, Pill } from '../ui';
import { C, ACTION_META, ROLE_META, STATUS_META } from '../theme';

const PAGE = 40;
const FILTERS = [['ALL', 'Everything'], ...Object.entries(ACTION_META).map(([k, v]) => [k, v.label])];

const dayLabel = (iso) => {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86400000);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
};

export default function ActivityPage({ apiRequest, technicians, tickets, notify, onOpenTicket }) {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState(null);
  const [type, setType] = useState('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const fetchPage = useCallback(
    async (offset, filter) => {
      const query = `?limit=${PAGE}&offset=${offset}${filter !== 'ALL' ? `&type=${filter}` : ''}`;
      return apiRequest(`/activity${query}`);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchPage(0, type)
      .then((data) => {
        if (cancelled) return;
        setItems(data.items);
        setTotal(data.total);
        setSummary(data.summary);
      })
      .catch((err) => !cancelled && notify('error', err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, fetchPage]);

  async function loadMore() {
    setLoadingMore(true);
    try {
      const data = await fetchPage(items.length, type);
      setItems((cur) => [...cur, ...data.items]);
      setTotal(data.total);
    } catch (err) {
      notify('error', err.message);
    } finally {
      setLoadingMore(false);
    }
  }

  const techName = (id) =>
    id == null || id === ''
      ? null
      : technicians.find((t) => String(t.user_id) === String(id))?.full_name || `user #${id}`;
  const status = (s) => (s ? <Pill color={STATUS_META[s]?.color || C.slate}>{STATUS_META[s]?.label || s}</Pill> : null);

  const describe = (e) => {
    switch (e.action) {
      case 'TICKET_CREATED':
        return <>raised a ticket, starting as {status(e.new_value)}</>;
      case 'STATUS_CHANGED':
        return <>changed the status from {status(e.old_value)} to {status(e.new_value)}</>;
      case 'ASSIGNED_TO_CHANGED': {
        const from = techName(e.old_value);
        const to = techName(e.new_value);
        if (!to) return <>unassigned the ticket from <b>{from}</b></>;
        if (!from) return <>assigned the ticket to <b>{to}</b></>;
        return <>reassigned the ticket from <b>{from}</b> to <b>{to}</b></>;
      }
      case 'COMMENT_ADDED':
        return <>commented on the ticket</>;
      case 'EMPLOYEE_RESOLUTION_CONFIRMATION':
        return e.new_value === 'CLOSED' ? (
          <>confirmed the fix, so the ticket was closed</>
        ) : (
          <>rejected the fix, so the ticket was reopened</>
        );
      default:
        return <>{e.action.replaceAll('_', ' ').toLowerCase()}</>;
    }
  };

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((e) =>
      `${e.actor_name} ${e.ticket_title || ''} ${e.ticket_id}`.toLowerCase().includes(q)
    );
  }, [items, search]);

  const groups = useMemo(() => {
    const map = new Map();
    visible.forEach((e) => {
      const key = dayLabel(e.created_at);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(e);
    });
    return [...map.entries()];
  }, [visible]);

  const openTicket = (id) => {
    const ticket = tickets.find((t) => t.ticket_id === id);
    if (ticket) onOpenTicket(ticket);
  };

  return (
    <>
      <section className="kpi-row">
        <Kpi label="Total events" value={summary?.total ?? '—'} hint="Every recorded change" color={C.teal} />
        <Kpi label="Today" value={summary?.today ?? '—'} hint="Events since midnight" color={C.cyan} />
        <Kpi label="Active people" value={summary?.active_people ?? '—'} hint="Made a change in 7 days" color={C.violet} />
        <Kpi label="Fixes rejected" value={summary?.fixes_rejected ?? '—'} hint="Resolutions sent back" color={C.coral} />
      </section>

      <section className="panel">
        <header className="panel-head">
          <div>
            <h2>Activity log</h2>
            <p>A full audit trail of who changed what, and when.</p>
          </div>
        </header>

        <div className="toolbar">
          <div className="search-box">
            <Icon name="search" size={16} />
            <input
              aria-label="Search activity"
              placeholder="Search loaded events by person or ticket"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="chips" role="group" aria-label="Event type">
            {FILTERS.map(([k, label]) => (
              <button key={k} type="button" className={type === k ? 'on' : ''} onClick={() => setType(k)}>
                {label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <Empty title="Loading activity…" />
        ) : groups.length === 0 ? (
          <Empty title="No events found" text="Try another event type or clear the search." />
        ) : (
          <>
            {groups.map(([day, events]) => (
              <div key={day} className="act-group">
                <h3 className="act-day">{day}</h3>
                <ul className="act-list">
                  {events.map((e) => {
                    const meta = ACTION_META[e.action] || { color: C.slate, icon: 'activity' };
                    return (
                      <li key={e.history_id} className="act-item">
                        <span className="act-dot" style={{ '--c': meta.color }}>
                          <Icon name={meta.icon} size={15} />
                        </span>
                        <div className="act-body">
                          <p>
                            <strong>{e.actor_name}</strong>
                            <span className="role-tag" style={{ '--c': ROLE_META[e.actor_role]?.color }}>
                              {ROLE_META[e.actor_role]?.label || e.actor_role}
                            </span>{' '}
                            {describe(e)}
                          </p>
                          <button type="button" className="act-ticket" onClick={() => openTicket(e.ticket_id)}>
                            <span className="id-chip">#{e.ticket_id}</span>
                            {e.ticket_title || 'Deleted ticket'}
                          </button>
                        </div>
                        <time dateTime={e.created_at} title={new Date(e.created_at).toLocaleString()}>
                          {new Date(e.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                        </time>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}

            <footer className="pager">
              <span>Showing {items.length} of {total} events</span>
              {items.length < total && (
                <button type="button" className="ghost-button" disabled={loadingMore} onClick={loadMore}>
                  {loadingMore ? 'Loading…' : 'Load more'}
                </button>
              )}
            </footer>
          </>
        )}
      </section>
    </>
  );
}
