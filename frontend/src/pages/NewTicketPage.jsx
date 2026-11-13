import { FaqItem } from '../ui';
import { STATUSES, STATUS_META } from '../theme';
import { matchFaqs } from '../helpContent';

const NEXT = {
  OPEN: 'We have your request.',
  ASSIGNED: 'A technician who covers this category owns it.',
  IN_PROGRESS: 'They are working on the fix.',
  RESOLVED: 'You are asked to confirm that it is fixed.',
  CLOSED: 'You confirmed it, so the ticket is closed.',
};

export default function NewTicketPage({ formPanel, form }) {
  const tips = matchFaqs(`${form.title} ${form.description}`, form.category, 3);
  const typed = form.title.trim() || form.description.trim();

  return (
    <div className="new-ticket-grid">
      {formPanel}

      <div className="side-stack">
        <section className="panel">
          <header className="panel-head">
            <div>
              <h2>Try these first</h2>
              <p>
                {typed
                  ? 'Matched to what you have written. They might fix it in minutes.'
                  : `Common fixes for ${form.category.toLowerCase()} problems. Start typing to see more specific ones.`}
              </p>
            </div>
          </header>
          {tips.length ? (
            <div className="faq-list">
              {tips.map((faq, i) => (
                <FaqItem key={faq.id} faq={faq} showCategory={false} defaultOpen={i === 0 && Boolean(typed)} />
              ))}
            </div>
          ) : (
            <p className="muted">No matching quick fix yet. Go ahead and submit the ticket.</p>
          )}
        </section>

        <section className="panel">
          <header className="panel-head">
            <div>
              <h2>What happens next</h2>
              <p>Every ticket follows the same path.</p>
            </div>
          </header>
          <ol className="next-steps">
            {STATUSES.map((s) => (
              <li key={s} style={{ '--c': STATUS_META[s].color }}>
                <span className="dot" />
                <div>
                  <strong>{STATUS_META[s].label}</strong>
                  <small>{NEXT[s]}</small>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
