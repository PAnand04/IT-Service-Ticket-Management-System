import { useEffect, useRef, useState } from 'react';
import Icon from '../Icons';
import { Empty, Pill, PriorityPill } from '../ui';
import { C, CATEGORIES, formatHours, hoursBetween, timeAgo } from '../theme';

const PAGE = 20;
const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Wraps every search word in <mark> so matches stand out.
function Highlight({ text, query }) {
  const words = [...new Set(query.toLowerCase().replace(/wi[\s-]?fi/g, 'wifi').split(/[^a-z0-9]+/).filter((w) => w.length >= 3))];
  if (!words.length || !text) return <>{text}</>;
  const parts = text.split(new RegExp(`(${words.map(escapeRegExp).join('|')})`, 'gi'));
  return (
    <>
      {parts.map((part, i) =>
        words.includes(part.toLowerCase()) ? <mark key={i}>{part}</mark> : <span key={i}>{part}</span>
      )}
    </>
  );
}

export default function KnowledgePage({ apiRequest, notify, seed }) {
  const [input, setInput] = useState(seed?.q || '');
  const [query, setQuery] = useState(seed?.q || '');
  const [category, setCategory] = useState(seed?.category || '');
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const request = useRef(0);

  // wait for a pause in typing before searching
  useEffect(() => {
    const t = setTimeout(() => setQuery(input.trim()), 300);
    return () => clearTimeout(t);
  }, [input]);

  const build = (offset) =>
    `/knowledge?limit=${PAGE}&offset=${offset}&q=${encodeURIComponent(query)}${
      category ? `&category=${encodeURIComponent(category)}` : ''
    }`;

  useEffect(() => {
    const id = ++request.current;
    setLoading(true);
    apiRequest(build(0))
      .then((data) => {
        if (id !== request.current) return; // a newer search replaced this one
        setItems(data.items);
        setTotal(data.total);
      })
      .catch((err) => id === request.current && notify('error', err.message))
      .finally(() => id === request.current && setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, category]);

  async function loadMore() {
    setLoadingMore(true);
    try {
      const data = await apiRequest(build(items.length));
      setItems((cur) => [...cur, ...data.items]);
    } catch (err) {
      notify('error', err.message);
    } finally {
      setLoadingMore(false);
    }
  }

  async function copyFix(text) {
    try {
      await navigator.clipboard.writeText(text);
      notify('success', 'Fix copied to the clipboard.');
    } catch {
      notify('error', 'Could not copy. Select the text and copy it manually.');
    }
  }

  return (
    <section className="panel">
      <header className="panel-head">
        <div>
          <h2>Knowledge base</h2>
          <p>Every fix your team has recorded. Search by problem, device or the steps taken.</p>
        </div>
      </header>

      <div className="toolbar kb-toolbar">
        <div className="search-box">
          <Icon name="search" size={16} />
          <input
            aria-label="Search the knowledge base"
            placeholder="e.g. wifi dropping, VPN timeout, printer offline"
            value={input}
            onChange={(e) => setInput(e.target.value)}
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

      {loading ? (
        <Empty title="Searching…" />
      ) : items.length === 0 ? (
        <Empty
          title={query || category ? 'No matching fixes yet' : 'No recorded fixes yet'}
          text={
            query || category
              ? 'Try fewer or different words, or clear the category. Fixes appear here once tickets are resolved with notes.'
              : 'Fixes appear here once technicians resolve tickets with resolution notes.'
          }
        >
          {(query || category) && (
            <button type="button" className="ghost-button" onClick={() => { setInput(''); setCategory(''); }}>
              Clear search
            </button>
          )}
        </Empty>
      ) : (
        <>
          <p className="kb-count">
            {total} fix{total === 1 ? '' : 'es'} {query ? 'match your search' : 'recorded'}, best matches first
          </p>
          <ul className="kb-list">
            {items.map((item) => (
              <li key={item.ticket_id} className="kb-card">
                <div className="kb-top">
                  <h3><Highlight text={item.title} query={query} /></h3>
                  <div className="kb-pills">
                    <Pill color={C.teal}>{item.category}</Pill>
                    <PriorityPill priority={item.priority} />
                    {item.status === 'CLOSED' ? (
                      <Pill color={C.jade}>Confirmed fix</Pill>
                    ) : (
                      <Pill color={C.amber}>Awaiting confirmation</Pill>
                    )}
                  </div>
                </div>

                <div className="kb-fix">
                  <small>How it was fixed</small>
                  <p><Highlight text={item.resolution_notes} query={query} /></p>
                </div>

                <details className="kb-problem">
                  <summary>Original problem</summary>
                  <p><Highlight text={item.description} query={query} /></p>
                </details>

                <div className="kb-foot">
                  <span>
                    Ticket #{item.ticket_id}
                    {item.technician_name ? `, fixed by ${item.technician_name}` : ''}
                    {item.resolved_at ? `, ${timeAgo(item.resolved_at)}` : ''}
                    {item.resolved_at ? `, took ${formatHours(hoursBetween(item.created_at, item.resolved_at))}` : ''}
                  </span>
                  <button type="button" className="ghost-button small" onClick={() => copyFix(item.resolution_notes)}>
                    <Icon name="copy" size={14} /> Copy fix
                  </button>
                </div>
              </li>
            ))}
          </ul>

          {items.length < total && (
            <footer className="pager">
              <span>Showing {items.length} of {total}</span>
              <button type="button" className="ghost-button" disabled={loadingMore} onClick={loadMore}>
                {loadingMore ? 'Loading…' : 'Load more'}
              </button>
            </footer>
          )}
        </>
      )}
    </section>
  );
}
