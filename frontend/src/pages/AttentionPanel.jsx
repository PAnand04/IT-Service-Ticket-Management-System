import Icon from '../Icons';
import { updateText } from '../updates';
import { timeAgo } from '../theme';

// Compact "what needs me" card for the employee dashboard.
export default function AttentionPanel({ awaiting, updates, unread, onGo, onOpen }) {
  const nothing = awaiting.length === 0 && unread === 0;

  return (
    <section className="panel attention-panel">
      <header className="panel-head">
        <div>
          <h2>Needs your attention</h2>
          <p>{nothing ? 'You are all caught up.' : 'Things waiting on you, most important first.'}</p>
        </div>
      </header>

      {awaiting.length > 0 && (
        <div className="attn-block">
          <h3>Confirm the fix ({awaiting.length})</h3>
          <ul>
            {awaiting.slice(0, 3).map((t) => (
              <li key={t.ticket_id}>
                <button type="button" className="attn-row" onClick={() => onGo('confirm')}>
                  <span className="id-chip">#{t.ticket_id}</span>
                  <span className="attn-title">{t.title}</span>
                  <span className="attn-when">{timeAgo(t.resolved_at)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {updates.length > 0 && (
        <div className="attn-block">
          <h3>Latest updates{unread ? ` (${unread} new)` : ''}</h3>
          <ul>
            {updates.slice(0, 3).map((e) => (
              <li key={e.history_id}>
                <button type="button" className="attn-row" onClick={() => onOpen(e.ticket_id)}>
                  <span className="id-chip">#{e.ticket_id}</span>
                  <span className="attn-title">{updateText(e)}</span>
                  <span className="attn-when">{timeAgo(e.created_at)}</span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="link-button" onClick={() => onGo('updates')}>See all updates</button>
        </div>
      )}

      <div className="attn-cta">
        <button type="button" className="primary-button wide" onClick={() => onGo('new')}>
          <Icon name="plus" size={16} /> Raise a new ticket
        </button>
        <button type="button" className="link-button" onClick={() => onGo('help')}>Browse quick fixes first</button>
      </div>
    </section>
  );
}
