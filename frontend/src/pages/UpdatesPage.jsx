import { useEffect, useMemo, useRef, useState } from 'react';
import Icon from '../Icons';
import { Kpi, Empty, Pill } from '../ui';
import { C, ACTION_META, STATUS_META } from '../theme';

const dayLabel = (iso) => {
  const d = new Date(iso);
  if (d.toDateString() === new Date().toDateString()) return 'Today';
  if (d.toDateString() === new Date(Date.now() - 86400000).toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
};

export default function UpdatesPage({ updates, loading, seenAt, onMarkSeen, onOpen }) {
  const [filter, setFilter] = useState('ALL');
  const [cutoff, setCutoff] = useState(null);
  const initial = useRef(null);

  // Remember what was unread when the page opened, so "New" tags stay visible
  // while you read, then mark everything as read when you leave.
  if (initial.current == null && seenAt != null) initial.current = seenAt;
  const lastSeen = cutoff ?? initial.current ?? Date.now();
  useEffect(() => () => onMarkSeen(), []); // eslint-disable-line react-hooks/exhaustive-deps

  const isNew = (e) => new Date(e.created_at).getTime() > lastSeen;
  const unread = updates.filter(isNew).length;
  const visible = useMemo(
    () => updates.filter((e) => filter === 'ALL' || isNew(e)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [updates, filter, lastSeen]
  );
  const groups = useMemo(() => {
    const map = new Map();
    visible.forEach((e) => {
      const key = dayLabel(e.created_at);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(e);
    });
    return [...map.entries()];
  }, [visible]);

  const sentence = (e) => {
    switch (e.action) {
      case 'STATUS_CHANGED':
        return (
          <>
            <strong>{e.actor_name}</strong> changed the status to{' '}
            <Pill color={STATUS_META[e.new_value]?.color || C.slate}>{STATUS_META[e.new_value]?.label || e.new_value}</Pill>
          </>
        );
      case 'ASSIGNED_TO_CHANGED':
        return e.assignee_name ? (
          <>Your ticket was assigned to <strong>{e.assignee_name}</strong></>
        ) : (
          <>Your ticket was unassigned and is waiting for a new technician</>
        );
      case 'COMMENT_ADDED':
        return (
          <>
            <strong>{e.actor_name}</strong> commented on your ticket
          </>
        );
      default:
        return <>{e.action.replaceAll('_', ' ').toLowerCase()}</>;
    }
  };

  const markAll = () => {
    setCutoff(Date.now());
    onMarkSeen();
  };

  return (
    <>
      <section className="kpi-row">
        <Kpi label="New updates" value={unread} hint="Since you last checked" color={C.teal} />
        <Kpi label="Total updates" value={updates.length} hint="Latest 50 across your tickets" color={C.slate} />
        <Kpi
          label="Assigned"
          value={updates.filter((e) => e.action === 'ASSIGNED_TO_CHANGED' && e.assignee_name).length}
          hint="Tickets picked up by a technician"
          color={C.violet}
        />
        <Kpi label="Comments" value={updates.filter((e) => e.action === 'COMMENT_ADDED').length} hint="Messages from your team" color={C.cyan} />
      </section>

      <section className="panel">
        <header className="panel-head">
          <div>
            <h2>What has happened</h2>
            <p>Changes to your tickets made by technicians and administrators.</p>
          </div>
          <button type="button" className="ghost-button" disabled={!unread} onClick={markAll}>
            <Icon name="check" size={16} /> Mark all as read
          </button>
        </header>

        <div className="chips status-chips" role="group" aria-label="Filter">
          <button type="button" className={filter === 'ALL' ? 'on' : ''} onClick={() => setFilter('ALL')}>
            All <b>{updates.length}</b>
          </button>
          <button type="button" className={filter === 'UNREAD' ? 'on' : ''} onClick={() => setFilter('UNREAD')}>
            Unread <b>{unread}</b>
          </button>
        </div>

        {loading ? (
          <Empty title="Loading updates…" />
        ) : groups.length === 0 ? (
          <Empty
            title={filter === 'UNREAD' ? 'No unread updates' : 'No updates yet'}
            text={filter === 'UNREAD' ? 'You have seen everything.' : 'When someone works on your tickets, it shows up here.'}
          />
        ) : (
          groups.map(([day, events]) => (
            <div key={day} className="act-group">
              <h3 className="act-day">{day}</h3>
              <ul className="act-list">
                {events.map((e) => {
                  const meta = ACTION_META[e.action] || { color: C.slate, icon: 'activity' };
                  return (
                    <li key={e.history_id} className={`act-item ${isNew(e) ? 'is-new' : ''}`}>
                      <span className="act-dot" style={{ '--c': meta.color }}>
                        <Icon name={meta.icon} size={15} />
                      </span>
                      <div className="act-body">
                        <p>
                          {sentence(e)}
                          {isNew(e) && <span className="new-tag">New</span>}
                        </p>
                        <button type="button" className="act-ticket" onClick={() => onOpen(e.ticket_id)}>
                          <span className="id-chip">#{e.ticket_id}</span>
                          {e.ticket_title}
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
          ))
        )}
      </section>
    </>
  );
}
