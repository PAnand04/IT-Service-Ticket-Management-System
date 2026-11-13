import { useMemo, useState } from 'react';
import Icon from '../Icons';
import { Empty, FaqItem } from '../ui';
import { CATEGORIES } from '../theme';
import { FAQS } from '../helpContent';

const words = (text) =>
  text.toLowerCase().replace(/wi[\s-]?fi/g, 'wifi').split(/[^a-z0-9]+/).filter((w) => w.length >= 2);

export default function HelpPage({ onNewTicket }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');

  const results = useMemo(() => {
    const terms = words(query);
    return FAQS.filter((f) => !category || f.category === category).filter((f) => {
      if (!terms.length) return true;
      const text = `${f.title} ${f.keywords.join(' ')} ${f.steps.join(' ')}`.toLowerCase().replace(/wi[\s-]?fi/g, 'wifi');
      return terms.every((t) => text.includes(t));
    });
  }, [query, category]);

  return (
    <>
      <section className="panel">
        <header className="panel-head">
          <div>
            <h2>Find a quick fix</h2>
            <p>Search by what is going wrong. Most of these take less than five minutes.</p>
          </div>
        </header>

        <div className="toolbar kb-toolbar">
          <div className="search-box">
            <Icon name="search" size={16} />
            <input
              aria-label="Search help"
              placeholder="e.g. wifi, printer, password, email"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
            />
          </div>
          <div className="chips" role="group" aria-label="Category">
            <button type="button" className={category === '' ? 'on' : ''} onClick={() => setCategory('')}>All</button>
            {CATEGORIES.map((c) => (
              <button key={c} type="button" className={category === c ? 'on' : ''} onClick={() => setCategory(c)}>
                {c}
              </button>
            ))}
          </div>
        </div>

        {results.length === 0 ? (
          <Empty title="No quick fix found" text="Try a simpler word, or raise a ticket and a technician will help.">
            <button type="button" className="primary-button" onClick={onNewTicket}>
              <Icon name="plus" size={16} /> Raise a ticket
            </button>
          </Empty>
        ) : (
          <>
            <p className="kb-count">{results.length} quick fix{results.length === 1 ? '' : 'es'}</p>
            <div className="faq-list">
              {results.map((faq) => (
                <FaqItem key={faq.id} faq={faq} />
              ))}
            </div>
          </>
        )}
      </section>

      <section className="panel help-cta">
        <div>
          <h2>Still stuck?</h2>
          <p>If none of these solve it, raise a ticket. We will route it to a technician who covers that area.</p>
        </div>
        <button type="button" className="primary-button" onClick={onNewTicket}>
          <Icon name="plus" size={16} /> Raise a ticket
        </button>
      </section>
    </>
  );
}
