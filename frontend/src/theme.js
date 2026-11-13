// Single source of truth for the colour story.
// These hex values are mirrored as CSS variables at the top of App.css.
//
//   Cool tones  = a ticket moving through its lifecycle (sky → violet → cyan → jade → slate)
//   Warm tones  = urgency (soft yellow → amber → coral)

export const C = {
  ink: '#0A2530',
  ink2: '#1D3B48',
  muted: '#54707D',
  faint: '#9DB1BA',
  line: '#DDE8EA',
  mist: '#EDF3F4',
  teal: '#0E7C86',
  tealSoft: '#D6EEEF',
  sky: '#3F8FD6',
  violet: '#7467D8',
  cyan: '#17A9B8',
  jade: '#2FAE6B',
  slate: '#8497A3',
  yellow: '#F2CF6B',
  amber: '#F4A62A',
  coral: '#E8553D',
};

export const STATUSES = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];
export const CATEGORIES = ['Hardware', 'Software', 'Network', 'Account Access', 'Other'];
export const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
export const CAPACITY = 5; // max active tickets per technician

export const STATUS_META = {
  OPEN: { label: 'Open', color: C.sky },
  ASSIGNED: { label: 'Assigned', color: C.violet },
  IN_PROGRESS: { label: 'In progress', color: C.cyan },
  RESOLVED: { label: 'Resolved', color: C.jade },
  CLOSED: { label: 'Closed', color: C.slate },
};

export const PRIORITY_META = {
  LOW: { label: 'Low', color: '#B9C6CC' },
  MEDIUM: { label: 'Medium', color: C.yellow },
  HIGH: { label: 'High', color: C.amber },
  URGENT: { label: 'Urgent', color: C.coral },
};

export const PRIORITY_RANK = { LOW: 1, MEDIUM: 2, HIGH: 3, URGENT: 4 };
export const ACTIVE_STATUSES = ['OPEN', 'ASSIGNED', 'IN_PROGRESS'];
export const DONE_STATUSES = ['RESOLVED', 'CLOSED'];

/* ---------- date helpers ---------- */

export const DAY = 86400000;

export const dayKey = (value) => {
  const d = new Date(value);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

export const lastNDays = (n) => {
  const today = dayKey(Date.now());
  return Array.from({ length: n }, (_, i) => today - (n - 1 - i) * DAY);
};

// Counts tickets per day for a date field (created_at / resolved_at).
export function countByDay(tickets, field, days) {
  const buckets = new Map(days.map((d) => [d, 0]));
  tickets.forEach((t) => {
    if (!t[field]) return;
    const key = dayKey(t[field]);
    if (buckets.has(key)) buckets.set(key, buckets.get(key) + 1);
  });
  return days.map((d) => buckets.get(d));
}

export const hoursBetween = (a, b) =>
  (new Date(b).getTime() - new Date(a).getTime()) / 3600000;

export function formatHours(h) {
  if (h == null || Number.isNaN(h)) return '—';
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  if (h < 48) return `${h.toFixed(1)} h`;
  return `${(h / 24).toFixed(1)} days`;
}

export function timeAgo(value) {
  if (!value) return '—';
  const seconds = (Date.now() - new Date(value).getTime()) / 1000;
  if (seconds < 60) return 'Just now';
  const minutes = seconds / 60;
  if (minutes < 60) return `${Math.floor(minutes)}m ago`;
  const hours = minutes / 60;
  if (hours < 24) return `${Math.floor(hours)}h ago`;
  const days = hours / 24;
  if (days < 30) return `${Math.floor(days)}d ago`;
  return new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export const initials = (name = '') =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('') || 'U';

/* ---------- admin additions ---------- */

// Target hours to resolve a ticket, used for SLA compliance in Reports.
export const SLA_HOURS = { URGENT: 4, HIGH: 8, MEDIUM: 24, LOW: 72 };

export const ROLE_META = {
  ADMIN: { label: 'Administrator', color: C.violet },
  TECHNICIAN: { label: 'Technician', color: C.cyan },
  EMPLOYEE: { label: 'Employee', color: C.teal },
};

export const ACTION_META = {
  TICKET_CREATED: { label: 'Created', color: C.sky, icon: 'plus' },
  STATUS_CHANGED: { label: 'Status', color: C.cyan, icon: 'refresh' },
  ASSIGNED_TO_CHANGED: { label: 'Assignment', color: C.violet, icon: 'users' },
  COMMENT_ADDED: { label: 'Comments', color: C.slate, icon: 'chat' },
  EMPLOYEE_RESOLUTION_CONFIRMATION: { label: 'Confirmations', color: C.jade, icon: 'check' },
};

export const toDateInput = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Downloads rows (array of arrays) as an Excel-friendly CSV file.
export function downloadCSV(filename, rows) {
  const escape = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = rows.map((r) => r.map(escape).join(',')).join('\r\n');
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/* ---------- technician additions ---------- */

// SLA clock for an unresolved ticket, measured from creation.
export function slaInfo(ticket, now = Date.now()) {
  const target = SLA_HOURS[ticket.priority] ?? 24;
  const age = (now - new Date(ticket.created_at).getTime()) / 3600000;
  const left = target - age;
  return {
    target,
    left,
    state: left < 0 ? 'overdue' : left <= target * 0.25 ? 'risk' : 'ok',
  };
}

// 0.4 -> "24 min", 5.2 -> "5 h", 70 -> "3 days"
export function formatDuration(hours) {
  const h = Math.abs(hours);
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  if (h < 48) return `${h < 10 ? h.toFixed(1).replace('.0', '') : Math.round(h)} h`;
  return `${Math.round(h / 24)} days`;
}
