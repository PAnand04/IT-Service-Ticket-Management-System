import { useEffect } from 'react';
import { C, STATUS_META, PRIORITY_META, initials } from './theme';

export const Pill = ({ color, children }) => (
  <span className="pill" style={{ '--c': color }}>
    <i />
    {children}
  </span>
);

export const StatusPill = ({ status }) => (
  <Pill color={STATUS_META[status]?.color || C.slate}>{STATUS_META[status]?.label || status}</Pill>
);

export const PriorityPill = ({ priority }) => (
  <Pill color={PRIORITY_META[priority]?.color || C.slate}>{PRIORITY_META[priority]?.label || priority}</Pill>
);

export const Avatar = ({ name, size = 34 }) => (
  <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.38 }}>
    {initials(name)}
  </span>
);

export const Kpi = ({ label, value, hint, color }) => (
  <div className="kpi-card" style={{ '--c': color }}>
    <span className="kpi-label">{label}</span>
    <strong className="kpi-value">{value}</strong>
    <small className="kpi-hint">{hint}</small>
  </div>
);

export const Empty = ({ title, text, children }) => (
  <div className="empty-state">
    <strong>{title}</strong>
    {text && <span>{text}</span>}
    {children}
  </div>
);

export function Modal({ title, subtitle, onClose, wide, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="overlay center" onClick={onClose}>
      <div
        className={`dialog ${wide ? 'wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <h2>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
        {children}
      </div>
    </div>
  );
}

// "Hardware, Network" -> ['Hardware', 'Network']
export const specsOf = (tech) =>
  tech?.specialties && tech.specialties !== 'Not configured'
    ? tech.specialties.split(',').map((s) => s.trim())
    : [];

// One expandable self-service fix (used by Help center and New ticket).
export function FaqItem({ faq, defaultOpen = false, showCategory = true }) {
  return (
    <details className="faq" open={defaultOpen}>
      <summary>
        <span>{faq.title}</span>
        {showCategory && <Pill color={C.teal}>{faq.category}</Pill>}
      </summary>
      <ol>
        {faq.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </details>
  );
}
