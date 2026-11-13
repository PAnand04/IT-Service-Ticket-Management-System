import { useEffect, useMemo, useState } from 'react';
import Icon from './Icons';
import DashboardCharts, { Sparkline } from './Charts';
import { Pill, StatusPill, PriorityPill, Avatar, specsOf } from './ui';
import UnassignedPage from './pages/UnassignedPage';
import UsersPage from './pages/UsersPage';
import ReportsPage from './pages/ReportsPage';
import ActivityPage from './pages/ActivityPage';
import ProfilePage from './pages/ProfilePage';
import QueuePage from './pages/QueuePage';
import PerformancePage from './pages/PerformancePage';
import KnowledgePage from './pages/KnowledgePage';
import NewTicketPage from './pages/NewTicketPage';
import ConfirmPage from './pages/ConfirmPage';
import UpdatesPage from './pages/UpdatesPage';
import HelpPage from './pages/HelpPage';
import AttentionPanel from './pages/AttentionPanel';
import {
  C,
  CAPACITY,
  CATEGORIES,
  PRIORITIES,
  STATUSES,
  STATUS_META,
  PRIORITY_META,
  PRIORITY_RANK,
  ACTIVE_STATUSES,
  DONE_STATUSES,
  lastNDays,
  countByDay,
  hoursBetween,
  formatHours,
  timeAgo,
} from './theme';
import './App.css';
import './admin.css';
import './technician.css';
import './employee.css';

const API = 'http://localhost:5000/api';
const PAGE_SIZE = 8;

const EMPTY_FORM = {
  title: '',
  description: '',
  category: 'Hardware',
  priority: 'MEDIUM',
};

/* ---------- smart triage (unchanged logic) ---------- */
function suggestTicketDetails(title, description) {
  const text = `${title} ${description}`.toLowerCase();

  const rules = [
    { category: 'Network', keywords: ['wifi', 'wi-fi', 'internet', 'network', 'router', 'vpn', 'connection'] },
    { category: 'Account Access', keywords: ['password', 'login', 'log in', 'locked out', 'account', 'permission', 'access denied'] },
    { category: 'Hardware', keywords: ['laptop', 'keyboard', 'mouse', 'monitor', 'printer', 'battery', 'hardware', 'computer'] },
    { category: 'Software', keywords: ['software', 'application', 'app crash', 'install', 'installation', 'bug', 'error', 'update'] },
  ];

  const matchedRule = rules.find((rule) => rule.keywords.some((k) => text.includes(k)));
  const category = matchedRule?.category || 'Other';

  let priority = 'MEDIUM';
  let priorityReason = 'No clear urgency indicators were found.';

  const urgentKeywords = ['system down', 'server down', 'entire office', 'all users', 'business stopped', 'data loss'];
  const highKeywords = ['unable to work', 'work stopped', 'cannot work', 'not working', 'completely broken', 'critical error'];
  const lowKeywords = ['how to', 'minor issue', 'suggestion', 'general query'];

  if (urgentKeywords.some((k) => text.includes(k))) {
    priority = 'URGENT';
    priorityReason = 'The description mentions a potentially widespread or critical disruption.';
  } else if (highKeywords.some((k) => text.includes(k))) {
    priority = 'HIGH';
    priorityReason = 'The description indicates a significant functional problem.';
  } else if (lowKeywords.some((k) => text.includes(k))) {
    priority = 'LOW';
    priorityReason = 'The description appears to indicate a minor issue or general query.';
  }

  return {
    category,
    priority,
    categoryReason: matchedRule
      ? `Matched keywords related to ${matchedRule.category}.`
      : 'No category-specific keywords matched; review the suggested category.',
    priorityReason,
  };
}

function App() {
  const [session, setSession] = useState(() => {
    try {
      const saved = localStorage.getItem('supportdesk_session');
      return saved ? JSON.parse(saved) : null;
    } catch {
      localStorage.removeItem('supportdesk_session');
      return null;
    }
  });

  const [loginForm, setLoginForm] = useState({ email: '', password: '' });
  const [tickets, setTickets] = useState([]);
  const [activePage, setActivePage] = useState('dashboard');
  const [loading, setLoading] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [form, setForm] = useState(EMPTY_FORM);
  const ticketSuggestions = suggestTicketDetails(form.title, form.description);

  // ticket list controls
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [sort, setSort] = useState({ key: 'created_at', dir: 'desc' });
  const [pageNum, setPageNum] = useState(1);

  // technician page controls
  const [technicianSearch, setTechnicianSearch] = useState('');
  const [techFilter, setTechFilter] = useState('ALL');
  const [techSort, setTechSort] = useState('load');

  // details drawer + resolution dialog
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [comments, setComments] = useState([]);
  const [history, setHistory] = useState([]);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailTab, setDetailTab] = useState('comments');
  const [commentDraft, setCommentDraft] = useState('');
  const [commentLoading, setCommentLoading] = useState(false);
  const [resolveDialog, setResolveDialog] = useState(null);
  const [resolveNotes, setResolveNotes] = useState('');

  const [technicians, setTechnicians] = useState([]);
  const [kbSeed, setKbSeed] = useState(null); // preset search for the knowledge base
  const [updates, setUpdates] = useState([]); // employee notifications
  const [updatesLoading, setUpdatesLoading] = useState(false);
  const [seenAt, setSeenAt] = useState(null);

  const user = session?.user;
  const role = user?.role;
  const isAdmin = role === 'ADMIN';
  const isTechnician = role === 'TECHNICIAN';
  const isEmployee = role === 'EMPLOYEE';

  /* ---------- API ---------- */
  async function apiRequest(path, options = {}) {
    const response = await fetch(`${API}${path}`, {
      ...options,
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(session?.token ? { Authorization: `Bearer ${session.token}` } : {}),
        ...options.headers,
      },
    });

    const data = await response.json().catch(() => ({}));

    if (response.status === 401 && session?.token) {
      logout();
      throw new Error('Your session has expired. Please log in again.');
    }
    if (!response.ok) {
      throw new Error(data.error || 'The request could not be completed.');
    }
    return data;
  }

  async function login(event) {
    event.preventDefault();
    setError('');
    setMessage('');
    setLoginLoading(true);

    try {
      const response = await fetch(`${API}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(loginForm),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) throw new Error(data.error || 'Login failed.');
      if (!data.token || !data.user) {
        throw new Error('The server returned an incomplete login response.');
      }

      const newSession = { token: data.token, user: data.user };
      localStorage.setItem('supportdesk_session', JSON.stringify(newSession));
      setSession(newSession);
      setLoginForm({ email: '', password: '' });
    } catch (err) {
      setError(err.message || 'Unable to log in. Check the backend.');
    } finally {
      setLoginLoading(false);
    }
  }

  function logout() {
    localStorage.removeItem('supportdesk_session');
    setSession(null);
    setTickets([]);
    setSelectedTicket(null);
    setUpdates([]);
    setSeenAt(null);
    setActivePage('dashboard');
    setError('');
    setMessage('');
    setForm(EMPTY_FORM);
  }

  async function loadTickets() {
    if (!session?.token) {
      setLoading(false);
      return [];
    }
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest('/tickets');
      const list = Array.isArray(data) ? data : [];
      setTickets(list);
      return list;
    } catch (err) {
      setError(err.message || 'Could not load tickets.');
      return [];
    } finally {
      setLoading(false);
    }
  }

  async function loadTechnicians() {
    try {
      setTechnicians(await apiRequest('/technicians'));
    } catch (err) {
      console.error('Unable to load technicians:', err);
    }
  }

  useEffect(() => {
    if (session?.token) loadTickets();
    else {
      setTickets([]);
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.token]);

  useEffect(() => {
    if (session?.user?.role === 'ADMIN') loadTechnicians();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user?.role]);

  /* ---------- employee updates (notifications) ---------- */
  const seenKey = session?.user ? `supportdesk_seen_${session.user.id}` : null;

  async function loadUpdates() {
    try {
      const data = await apiRequest('/updates');
      setUpdates(Array.isArray(data.items) ? data.items : []);
    } catch (err) {
      console.error('Unable to load updates:', err);
    } finally {
      setUpdatesLoading(false);
    }
  }

  function markUpdatesSeen() {
    if (!seenKey) return;
    const now = Date.now();
    localStorage.setItem(seenKey, String(now));
    setSeenAt(now);
  }

  // The first time someone opens the app, nothing from before counts as unread.
  useEffect(() => {
    if (!seenKey) return;
    let saved = Number(localStorage.getItem(seenKey));
    if (!saved) {
      saved = Date.now();
      localStorage.setItem(seenKey, String(saved));
    }
    setSeenAt(saved);
  }, [seenKey]);

  // Load updates, then refresh every minute so the badge stays current.
  useEffect(() => {
    if (session?.user?.role !== 'EMPLOYEE') return undefined;
    setUpdatesLoading(true);
    loadUpdates();
    const timer = setInterval(loadUpdates, 60000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.token]);

  // toasts clear themselves
  useEffect(() => {
    if (!message) return undefined;
    const t = setTimeout(() => setMessage(''), 4500);
    return () => clearTimeout(t);
  }, [message]);
  useEffect(() => {
    if (!error || !session?.token) return undefined;
    const t = setTimeout(() => setError(''), 7000);
    return () => clearTimeout(t);
  }, [error, session?.token]);

  // Escape closes the drawer / dialog
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      if (resolveDialog) setResolveDialog(null);
      else if (selectedTicket) closeDetails();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // back to page 1 whenever filters change
  useEffect(() => {
    setPageNum(1);
  }, [search, statusFilter, priorityFilter, categoryFilter]);

  /* ---------- ticket actions ---------- */
  async function createTicket(event) {
    event.preventDefault();
    setMessage('');
    setError('');
    try {
      const data = await apiRequest('/tickets', { method: 'POST', body: JSON.stringify(form) });
      setMessage(`Ticket #${data.ticketId ?? data.ticket_id ?? ''} created. ${data.message || ''}`.trim());
      setForm(EMPTY_FORM);
      await loadTickets();
    } catch (err) {
      setError(err.message || 'Unable to create ticket.');
    }
  }

  async function updateTicket(ticket, changes) {
    setMessage('');
    setError('');
    try {
      await apiRequest(`/tickets/${ticket.ticket_id}`, { method: 'PATCH', body: JSON.stringify(changes) });
      const fresh = await loadTickets();
      // keep the open drawer in sync with the saved ticket
      setSelectedTicket((current) =>
        current?.ticket_id === ticket.ticket_id
          ? fresh.find((t) => t.ticket_id === ticket.ticket_id) || { ...current, ...changes }
          : current
      );
      setMessage(`Ticket #${ticket.ticket_id} updated.`);
    } catch (err) {
      setError(err.message || 'Unable to update ticket.');
      await loadTickets();
    }
  }

  async function openTicketDetails(ticket) {
    setSelectedTicket(ticket);
    setComments([]);
    setHistory([]);
    setCommentDraft('');
    setDetailTab('comments');
    setDetailsLoading(true);
    setError('');
    try {
      const [commentsData, historyData] = await Promise.all([
        apiRequest(`/tickets/${ticket.ticket_id}/comments`),
        apiRequest(`/tickets/${ticket.ticket_id}/history`),
      ]);
      setComments(Array.isArray(commentsData) ? commentsData : []);
      setHistory(Array.isArray(historyData) ? historyData : []);
    } catch (err) {
      setError(err.message || 'Unable to load ticket details.');
    } finally {
      setDetailsLoading(false);
    }
  }

  function closeDetails() {
    setSelectedTicket(null);
    setComments([]);
    setHistory([]);
    setCommentDraft('');
  }

  async function addComment(event) {
    event.preventDefault();
    if (!selectedTicket || !commentDraft.trim()) {
      setError('Please enter a comment before submitting.');
      return;
    }
    setCommentLoading(true);
    setError('');
    setMessage('');
    try {
      await apiRequest(`/tickets/${selectedTicket.ticket_id}/comments`, {
        method: 'POST',
        body: JSON.stringify({ comment_text: commentDraft.trim() }),
      });
      setCommentDraft('');
      await openTicketDetails(selectedTicket);
      setMessage(`Comment added to ticket #${selectedTicket.ticket_id}.`);
    } catch (err) {
      setError(err.message || 'Unable to add the comment.');
    } finally {
      setCommentLoading(false);
    }
  }

  async function confirmResolution(ticket, confirmed, { openAfter = true } = {}) {
    setError('');
    setMessage('');
    try {
      const result = await apiRequest(`/tickets/${ticket.ticket_id}/confirmation`, {
        method: 'PATCH',
        body: JSON.stringify({ confirmed }),
      });
      setMessage(result.message);
      await loadTickets();
      if (openAfter) {
        await openTicketDetails({
          ...ticket,
          status: result.status,
          employee_confirmed: result.employee_confirmed,
        });
      }
    } catch (err) {
      setError(err.message || 'Unable to submit your response.');
    }
  }

  async function changeStatus(ticket, newStatus) {
    // technicians must record resolution notes (replaces the old browser prompt)
    if (isTechnician && newStatus === 'RESOLVED') {
      setResolveNotes(ticket.resolution_notes || '');
      setResolveDialog({ ticket, status: newStatus });
      return;
    }
    await updateTicket(ticket, { status: newStatus });
  }

  async function submitResolution(event) {
    event.preventDefault();
    if (!resolveNotes.trim()) return;
    const { ticket, status } = resolveDialog;
    setResolveDialog(null);
    await updateTicket(ticket, { status, resolution_notes: resolveNotes.trim() });
  }

  // Jump to the tickets page with filters preset (used by KPI cards and charts)
  // "Similar fixes" shortcut: open the knowledge base pre-filled from a ticket
  function findFixes(ticket) {
    setKbSeed({ q: ticket.title, category: ticket.category });
    setActivePage('knowledge');
  }

  function drillToTickets({ status = 'ALL', priority = 'ALL', category = 'ALL', search: text = '' } = {}) {
    setActivePage('tickets');
    setStatusFilter(status);
    setPriorityFilter(priority);
    setCategoryFilter(category);
    setSearch(text);
  }

  function resetFilters() {
    setSearch('');
    setStatusFilter('ALL');
    setPriorityFilter('ALL');
    setCategoryFilter('ALL');
  }

  const notify = (kind, text) => (kind === 'error' ? setError(text) : setMessage(text));

  // Used by admin pages after they change tickets or people.
  async function refreshAll(kind, text) {
    if (text) notify(kind, text);
    await Promise.all([loadTickets(), loadTechnicians()]);
  }

  /* ---------- derived data ---------- */
  const count = (status) => tickets.filter((t) => t.status === status).length;
  const activeCount = tickets.filter((t) => ACTIVE_STATUSES.includes(t.status)).length;
  const urgentCount = tickets.filter((t) => t.priority === 'URGENT').length;
  const unassignedCount = tickets.filter((t) => t.assigned_to == null).length;
  const awaitingConfirm = tickets.filter((t) => t.status === 'RESOLVED');
  const unreadUpdates = seenAt
    ? updates.filter((e) => new Date(e.created_at).getTime() > seenAt).length
    : 0;
  const openTicketById = (id) => {
    const ticket = tickets.find((t) => t.ticket_id === id);
    if (ticket) openTicketDetails(ticket);
  };
  const unassignedActive = tickets.filter(
    (t) => t.assigned_to == null && ACTIVE_STATUSES.includes(t.status)
  ).length;

  const avgResolution = useMemo(() => {
    const done = tickets.filter((t) => t.resolved_at && DONE_STATUSES.includes(t.status));
    if (!done.length) return null;
    return done.reduce((s, t) => s + hoursBetween(t.created_at, t.resolved_at), 0) / done.length;
  }, [tickets]);

  const days14 = useMemo(() => lastNDays(14), []);
  const spark = (predicate) => countByDay(tickets.filter(predicate), 'created_at', days14);

  const visibleTickets = tickets.filter((ticket) => {
    const matchesStatus =
      statusFilter === 'ALL' ||
      (statusFilter === 'PENDING' && ACTIVE_STATUSES.includes(ticket.status)) ||
      ticket.status === statusFilter;
    const matchesPriority = priorityFilter === 'ALL' || ticket.priority === priorityFilter;
    const matchesCategory = categoryFilter === 'ALL' || ticket.category === categoryFilter;
    const haystack = `${ticket.ticket_id} ${ticket.title} ${ticket.description || ''} ${ticket.category || ''} ${
      ticket.technician_name || ''
    }`.toLowerCase();
    return matchesStatus && matchesPriority && matchesCategory && haystack.includes(search.toLowerCase());
  });

  const sortedTickets = [...visibleTickets].sort((a, b) => {
    const dir = sort.dir === 'asc' ? 1 : -1;
    let x;
    let y;
    if (sort.key === 'priority') {
      x = PRIORITY_RANK[a.priority];
      y = PRIORITY_RANK[b.priority];
    } else if (sort.key === 'ticket_id') {
      x = a.ticket_id;
      y = b.ticket_id;
    } else {
      x = new Date(a.created_at).getTime();
      y = new Date(b.created_at).getTime();
    }
    return (x > y ? 1 : x < y ? -1 : 0) * dir;
  });
  const totalPages = Math.max(1, Math.ceil(sortedTickets.length / PAGE_SIZE));
  const currentPage = Math.min(pageNum, totalPages);
  const pageTickets = sortedTickets.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const toggleSort = (key) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' }));

  // technician roster
  const getTechnicianTickets = (tech) => tickets.filter((t) => Number(t.assigned_to) === Number(tech.user_id));
  const loadLevel = (tech) => {
    const n = Number(tech.active_tickets || 0);
    if (n >= CAPACITY) return { key: 'FULL', label: 'At capacity', color: C.coral };
    if (n >= 3) return { key: 'BUSY', label: 'Busy', color: C.amber };
    return { key: 'FREE', label: 'Available', color: C.jade };
  };
  const roster = technicians
    .map((tech) => {
      const mine = getTechnicianTickets(tech);
      return {
        ...tech,
        name: tech.full_name || tech.name || 'Unnamed',
        active: Number(tech.active_tickets || 0),
        inProgress: mine.filter((t) => t.status === 'IN_PROGRESS').length,
        completed: mine.filter((t) => DONE_STATUSES.includes(t.status)).length,
        specs: (tech.specialties && tech.specialties !== 'Not configured'
          ? tech.specialties.split(',').map((s) => s.trim())
          : []),
        level: loadLevel(tech),
      };
    })
    .filter((t) => `${t.name} ${t.email || ''}`.toLowerCase().includes(technicianSearch.toLowerCase()))
    .filter((t) => techFilter === 'ALL' || t.level.key === techFilter)
    .sort((a, b) =>
      techSort === 'name'
        ? a.name.localeCompare(b.name)
        : techSort === 'done'
          ? b.completed - a.completed
          : b.active - a.active || a.name.localeCompare(b.name)
    );
  const totalActive = technicians.reduce((s, t) => s + Number(t.active_tickets || 0), 0);
  const utilisation = technicians.length ? Math.round((totalActive / (technicians.length * CAPACITY)) * 100) : 0;

  /* =====================================================
     LOGIN
  ===================================================== */
  if (!user || !session?.token) {
    return (
      <div className="login-page">
        <div className="login-shell">
          <section className="login-form-side">
            <div className="login-card">
              <div className="brand brand-inline">
                <span className="brand-icon">
                  <Icon name="tickets" size={20} />
                </span>
                <strong>SupportDesk</strong>
              </div>

              <h1>Sign in to your workspace</h1>
              <p className="subtitle">Manage your support requests in one place.</p>

              {error && <div className="notice error">{error}</div>}

              <form onSubmit={login}>
                <label htmlFor="login-email">Work email</label>
                <div className="field-icon">
                  <Icon name="mail" />
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="username"
                    required
                    placeholder="you@company.com"
                    value={loginForm.email}
                    onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
                  />
                </div>

                <label htmlFor="login-password">Password</label>
                <div className="field-icon">
                  <Icon name="lock" />
                  <input
                    id="login-password"
                    type="password"
                    autoComplete="current-password"
                    required
                    placeholder="Enter your password"
                    value={loginForm.password}
                    onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                  />
                </div>

                <button className="primary-button wide" type="submit" disabled={loginLoading}>
                  {loginLoading ? 'Signing in…' : 'Sign in'}
                </button>
              </form>

              <div className="login-note">
                <Icon name="spark" size={16} />
                <p>
                  <strong>Your workspace, securely.</strong>
                  <span>What you see depends on your assigned role.</span>
                </p>
              </div>
            </div>
          </section>

          <aside className="login-art" aria-label="SupportDesk ticket lifecycle">
            <svg className="art-network" viewBox="0 0 520 680" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
              <path d="M40 30 L160 120 L280 45 L420 145 L500 35 M40 30 L90 250 L160 120 L250 220 L420 145 L390 330 L500 35 M90 250 L35 430 L180 500 L250 220 L390 330 L500 460 M35 430 L110 620 L180 500 L320 610 L390 330 L500 460 L480 650 M160 120 L190 350 L90 250 M190 350 L250 220 M190 350 L180 500 M250 220 L320 360 L390 330 M320 360 L320 610 M320 360 L500 460" />
              {[[40,30],[160,120],[280,45],[420,145],[500,35],[90,250],[250,220],[390,330],[35,430],[180,500],[320,610],[500,460],[480,650],[190,350],[320,360],[110,620]].map(([cx, cy]) => (
                <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="5" />
              ))}
            </svg>

            <div className="art-content">
              <h2>Every request, tracked from first report to confirmed fix.</h2>
              <ol className="lifecycle">
                {STATUSES.map((s, i) => (
                  <li key={s} style={{ '--c': STATUS_META[s].color, '--i': i }}>
                    <span className="lc-dot" />
                    <span className="lc-label">{STATUS_META[s].label}</span>
                  </li>
                ))}
              </ol>
            </div>
          </aside>
        </div>
      </div>
    );
  }

  /* =====================================================
     APP SHELL
  ===================================================== */
  const roleLabel = { ADMIN: 'Administrator', TECHNICIAN: 'Technician', EMPLOYEE: 'Employee' }[role] || 'User';
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const firstName = (user.name || '').split(' ')[0];

  const PAGES = {
    technicians: ['Technicians', 'Your support team, their workload and what they cover.'],
    unassigned: ['Unassigned queue', 'Tickets waiting for an owner, most urgent first.'],
    users: ['Users', 'Add people, set roles and control who can sign in.'],
    reports: ['Reports', 'Performance, SLA compliance and exports for any period.'],
    activity: ['Activity log', 'An audit trail of every change across all tickets.'],
    queue: ['My queue', 'Your active tickets, closest to missing their SLA first.'],
    performance: ['My performance', 'How fast and how reliably you resolve tickets.'],
    knowledge: ['Knowledge base', 'Search every fix your team has recorded before solving it again.'],
    new: ['New ticket', 'Tell us what is wrong and we will route it to the right technician.'],
    confirm: ['Confirm fixes', 'Tell us whether the work done on your tickets really solved the problem.'],
    updates: ['Updates', 'What has happened on your tickets since you last looked.'],
    help: ['Help center', 'Quick fixes for common problems. Many take under five minutes.'],
    profile: ['Your profile', 'Account details and password.'],
  };
  const pageTitle =
    PAGES[activePage]?.[0] ||
    (activePage === 'tickets'
      ? isEmployee ? 'My tickets' : isTechnician ? 'All my tickets' : 'Ticket management'
      : `${greeting}, ${firstName}`);
  const pageSubtitle =
    PAGES[activePage]?.[1] ||
    (isEmployee
      ? 'Create support requests and track their progress.'
      : isTechnician
        ? 'Review assigned requests and update their progress.'
        : 'Monitor requests, assignments and resolution progress.');

  const kpis = [
    { key: 'ALL', label: 'All tickets', value: tickets.length, hint: 'Everything you can see', color: C.teal, data: spark(() => true), go: {} },
    { key: 'PENDING', label: 'Pending', value: activeCount, hint: 'Open, assigned or in progress', color: C.cyan, data: spark((t) => ACTIVE_STATUSES.includes(t.status)), go: { status: 'PENDING' } },
    { key: 'URGENT', label: 'Urgent', value: urgentCount, hint: 'Highest priority tickets', color: C.coral, data: spark((t) => t.priority === 'URGENT'), go: { priority: 'URGENT' } },
    { key: 'RESOLVED', label: 'Resolved', value: count('RESOLVED'), hint: 'Awaiting employee confirmation', color: C.jade, data: spark((t) => t.status === 'RESOLVED'), go: { status: 'RESOLVED' } },
    { key: 'CLOSED', label: 'Closed', value: count('CLOSED'), hint: 'Resolution confirmed', color: C.slate, data: spark((t) => t.status === 'CLOSED'), go: { status: 'CLOSED' } },
    { key: 'AVG', label: 'Avg. resolution', value: formatHours(avgResolution), hint: 'Created to resolved', color: C.amber, data: null },
  ];

  const navGroups = isAdmin
    ? [
        { title: 'Workspace', items: [
          { key: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
          { key: 'tickets', label: 'All tickets', icon: 'tickets' },
          { key: 'unassigned', label: 'Unassigned', icon: 'inbox', badge: unassignedActive },
        ] },
        { title: 'Team', items: [
          { key: 'technicians', label: 'Technicians', icon: 'users' },
          { key: 'users', label: 'Users', icon: 'userPlus' },
        ] },
        { title: 'Insights', items: [
          { key: 'reports', label: 'Reports', icon: 'chart' },
          { key: 'activity', label: 'Activity log', icon: 'activity' },
          { key: 'knowledge', label: 'Knowledge base', icon: 'book' },
        ] },
      ]
    : isTechnician
      ? [
        { title: 'Workspace', items: [
          { key: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
          { key: 'queue', label: 'My queue', icon: 'queue', badge: activeCount },
          { key: 'tickets', label: 'All my tickets', icon: 'tickets' },
        ] },
        { title: 'Insights', items: [
          { key: 'performance', label: 'My performance', icon: 'chart' },
          { key: 'knowledge', label: 'Knowledge base', icon: 'book' },
        ] },
      ]
    : [
        { title: 'Workspace', items: [
          { key: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
          { key: 'new', label: 'New ticket', icon: 'plus' },
          { key: 'tickets', label: 'My tickets', icon: 'tickets' },
        ] },
        { title: 'Follow-up', items: [
          { key: 'confirm', label: 'Confirm fixes', icon: 'check', badge: awaitingConfirm.length },
          { key: 'updates', label: 'Updates', icon: 'bell', badge: unreadUpdates, tone: 'info' },
        ] },
        { title: 'Support', items: [
          { key: 'help', label: 'Help center', icon: 'help' },
        ] },
      ];

  const SortHead = ({ k, children }) => (
    <th aria-sort={sort.key === k ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="th-sort" onClick={() => toggleSort(k)}>
        {children}
        <Icon name={sort.key === k ? (sort.dir === 'asc' ? 'sortUp' : 'sortDown') : 'sort'} size={14} />
      </button>
    </th>
  );

  const createPanel = (
    <section className="panel create-panel">
      <header className="panel-head">
        <div>
          <h2>Create a ticket</h2>
          <p>Describe the problem and we will suggest a category and priority.</p>
        </div>
      </header>

      <form onSubmit={createTicket}>
        <label htmlFor="title">Issue title</label>
        <input
          id="title"
          required
          maxLength={150}
          placeholder="e.g. Laptop Wi-Fi not working"
          value={form.title}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
        />

        <label htmlFor="description">Description</label>
        <textarea
          id="description"
          required
          rows={3}
          placeholder="What happened, and what did you expect?"
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
        />

        <div className="triage">
          <div className="triage-head">
            <Icon name="spark" size={16} />
            <strong>Smart triage</strong>
            <span>Based on your description</span>
          </div>
          <div className="triage-grid">
            <div>
              <small>Suggested category</small>
              <strong>{ticketSuggestions.category}</strong>
              <span>{ticketSuggestions.categoryReason}</span>
            </div>
            <div>
              <small>Suggested priority</small>
              <PriorityPill priority={ticketSuggestions.priority} />
              <span>{ticketSuggestions.priorityReason}</span>
            </div>
          </div>
          <button
            className="ghost-button"
            type="button"
            onClick={() =>
              setForm((cur) => ({ ...cur, category: ticketSuggestions.category, priority: ticketSuggestions.priority }))
            }
          >
            Use these suggestions
          </button>
        </div>

        <div className="form-row">
          <div>
            <label htmlFor="category">Category</label>
            <select id="category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="priority">Priority</label>
            <select id="priority" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>{PRIORITY_META[p].label}</option>
              ))}
            </select>
          </div>
        </div>

        <button className="primary-button wide" type="submit">
          <Icon name="plus" size={16} /> Submit ticket
        </button>
      </form>
    </section>
  );

  return (
    <div className="app-shell">
      {/* ---------- sidebar ---------- */}
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-icon">
            <Icon name="tickets" size={20} />
          </span>
          <div>
            <strong>SupportDesk</strong>
            <small>Ticket management</small>
          </div>
        </div>

        <nav aria-label="Main">
          {navGroups.map((group) => (
            <div key={group.title} className="nav-group">
              {navGroups.length > 1 && <span className="nav-section">{group.title}</span>}
              {group.items.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={`nav-item ${activePage === item.key ? 'active' : ''}`}
                  aria-current={activePage === item.key ? 'page' : undefined}
                  onClick={() => {
                    if (item.key === 'knowledge') setKbSeed(null);
                    setActivePage(item.key);
                  }}
                >
                  <Icon name={item.icon} />
                  {item.label}
                  {item.badge > 0 && <span className={`nav-badge ${item.tone || ''}`}>{item.badge}</span>}
                </button>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-foot">
          <button
            type="button"
            className={`sidebar-user ${activePage === 'profile' ? 'active' : ''}`}
            onClick={() => setActivePage('profile')}
            title="Open your profile"
          >
            <Avatar name={user.name} size={36} />
            <div>
              <strong>{user.name}</strong>
              <small>{roleLabel}</small>
            </div>
          </button>
          <button type="button" className="sidebar-logout" onClick={logout}>
            <Icon name="logout" size={16} /> Log out
          </button>
        </div>
      </aside>

      {/* ---------- main ---------- */}
      <main className="main-content">
        <header className="topbar">
          <div>
            <h1>{pageTitle}</h1>
            <p className="subtitle">{pageSubtitle}</p>
          </div>
          <button
            className="ghost-button"
            type="button"
            onClick={() => {
              loadTickets();
              if (isAdmin) loadTechnicians();
            }}
          >
            <Icon name="refresh" size={16} /> Refresh data
          </button>
        </header>

        {(message || error) && (
          <div className="toast-stack" role="status">
            {message && (
              <div className="toast success">
                <Icon name="check" size={18} />
                <span>{message}</span>
                <button type="button" aria-label="Dismiss" onClick={() => setMessage('')}>
                  <Icon name="close" size={14} />
                </button>
              </div>
            )}
            {error && (
              <div className="toast danger">
                <span>{error}</span>
                <button type="button" aria-label="Dismiss" onClick={() => setError('')}>
                  <Icon name="close" size={14} />
                </button>
              </div>
            )}
          </div>
        )}

        {/* ---------- dashboard ---------- */}
        {activePage === 'dashboard' && (
          <>
            <section className="kpi-row" aria-label="Ticket summary">
              {kpis.map((k) => {
                const body = (
                  <>
                    <span className="kpi-label">{k.label}</span>
                    <strong className="kpi-value">{k.value}</strong>
                    <small className="kpi-hint">{k.hint}</small>
                    {k.data && <Sparkline data={k.data} color={k.color} />}
                  </>
                );
                return k.go ? (
                  <button
                    key={k.key}
                    type="button"
                    className="kpi-card clickable"
                    style={{ '--c': k.color }}
                    onClick={() => drillToTickets(k.go)}
                  >
                    {body}
                  </button>
                ) : (
                  <div key={k.key} className="kpi-card" style={{ '--c': k.color }}>
                    {body}
                  </div>
                );
              })}
            </section>

            <DashboardCharts
              tickets={tickets}
              technicians={technicians}
              isAdmin={isAdmin}
              onDrill={drillToTickets}
              lead={
                isEmployee ? (
                  <AttentionPanel
                    awaiting={awaitingConfirm}
                    updates={updates}
                    unread={unreadUpdates}
                    onGo={setActivePage}
                    onOpen={openTicketById}
                  />
                ) : null
              }
            />
          </>
        )}

        {/* ---------- technicians ---------- */}
        {activePage === 'technicians' && isAdmin && (
          <>
            <section className="kpi-row" aria-label="Team summary">
              <div className="kpi-card" style={{ '--c': C.teal }}>
                <span className="kpi-label">Technicians</span>
                <strong className="kpi-value">{technicians.length}</strong>
                <small className="kpi-hint">On the support team</small>
              </div>
              <div className="kpi-card" style={{ '--c': C.violet }}>
                <span className="kpi-label">Assigned tickets</span>
                <strong className="kpi-value">{tickets.filter((t) => t.assigned_to != null).length}</strong>
                <small className="kpi-hint">Across all technicians</small>
              </div>
              <div className="kpi-card" style={{ '--c': C.coral }}>
                <span className="kpi-label">Unassigned</span>
                <strong className="kpi-value">{unassignedCount}</strong>
                <small className="kpi-hint">Waiting for an owner</small>
              </div>
              <div className="kpi-card" style={{ '--c': C.amber }}>
                <span className="kpi-label">Team utilisation</span>
                <strong className="kpi-value">{utilisation}%</strong>
                <small className="kpi-hint">{totalActive} of {technicians.length * CAPACITY} active slots used</small>
              </div>
            </section>

            <div className="tech-layout">
              <section className="panel">
                <header className="panel-head">
                  <div>
                    <h2>Team roster</h2>
                    <p>{roster.length} of {technicians.length} technicians shown</p>
                  </div>
                </header>

                <div className="toolbar">
                  <div className="search-box">
                    <Icon name="search" size={16} />
                    <input
                      aria-label="Search technicians"
                      placeholder="Search by name or email"
                      value={technicianSearch}
                      onChange={(e) => setTechnicianSearch(e.target.value)}
                    />
                  </div>
                  <div className="chips" role="group" aria-label="Availability">
                    {[['ALL', 'Everyone'], ['FREE', 'Available'], ['BUSY', 'Busy'], ['FULL', 'At capacity']].map(([k, label]) => (
                      <button key={k} type="button" className={techFilter === k ? 'on' : ''} onClick={() => setTechFilter(k)}>
                        {label}
                      </button>
                    ))}
                  </div>
                  <select aria-label="Sort technicians" value={techSort} onChange={(e) => setTechSort(e.target.value)}>
                    <option value="load">Sort: heaviest load</option>
                    <option value="name">Sort: name</option>
                    <option value="done">Sort: most completed</option>
                  </select>
                </div>

                {roster.length === 0 ? (
                  <div className="empty-state">
                    <strong>No technicians match</strong>
                    <span>Try a different name or clear the availability filter.</span>
                  </div>
                ) : (
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Technician</th>
                          <th>Specialisations</th>
                          <th>Workload</th>
                          <th className="num">In progress</th>
                          <th className="num">Completed</th>
                          <th>Status</th>
                          <th aria-label="Actions" />
                        </tr>
                      </thead>
                      <tbody>
                        {roster.map((tech) => (
                          <tr key={tech.user_id}>
                            <td>
                              <div className="person">
                                <Avatar name={tech.name} />
                                <div>
                                  <strong>{tech.name}</strong>
                                  <small>{tech.email || '—'}</small>
                                </div>
                              </div>
                            </td>
                            <td>
                              <div className="tag-list">
                                {tech.specs.length ? tech.specs.map((s) => <span key={s} className="tag">{s}</span>) : <span className="muted">Not configured</span>}
                              </div>
                            </td>
                            <td>
                              <div className="meter" style={{ '--c': tech.level.color }}>
                                <div className="meter-track">
                                  <div style={{ width: `${Math.min(100, (tech.active / CAPACITY) * 100)}%` }} />
                                </div>
                                <span>{tech.active} / {CAPACITY}</span>
                              </div>
                            </td>
                            <td className="num">{tech.inProgress}</td>
                            <td className="num">{tech.completed}</td>
                            <td><Pill color={tech.level.color}>{tech.level.label}</Pill></td>
                            <td className="actions">
                              <button type="button" className="ghost-button small" onClick={() => drillToTickets({ search: tech.name })}>
                                View tickets
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="panel">
                <header className="panel-head">
                  <div>
                    <h2>Coverage by category</h2>
                    <p>Technicians available against tickets waiting</p>
                  </div>
                </header>
                <ul className="coverage">
                  {CATEGORIES.map((cat) => {
                    const techs = technicians.filter((t) => (t.specialties || '').includes(cat)).length;
                    const waiting = tickets.filter((t) => t.category === cat && ACTIVE_STATUSES.includes(t.status)).length;
                    const gap = techs === 0 && waiting > 0;
                    return (
                      <li key={cat}>
                        <div className="coverage-top">
                          <strong>{cat}</strong>
                          {gap ? <Pill color={C.coral}>No coverage</Pill> : <span>{techs} technician{techs === 1 ? '' : 's'}</span>}
                        </div>
                        <div className="meter-track" style={{ '--c': gap ? C.coral : C.teal }}>
                          <div style={{ width: `${tickets.length ? Math.min(100, (waiting / Math.max(1, activeCount)) * 100) : 0}%` }} />
                        </div>
                        <small>{waiting} unresolved ticket{waiting === 1 ? '' : 's'}</small>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </div>
          </>
        )}

        {/* ---------- admin pages ---------- */}
        {activePage === 'unassigned' && isAdmin && (
          <UnassignedPage
            tickets={tickets}
            technicians={technicians}
            apiRequest={apiRequest}
            onOpen={openTicketDetails}
            onDone={refreshAll}
          />
        )}
        {activePage === 'users' && isAdmin && (
          <UsersPage apiRequest={apiRequest} currentUser={user} notify={notify} onChanged={loadTechnicians} />
        )}
        {activePage === 'reports' && isAdmin && <ReportsPage tickets={tickets} technicians={technicians} />}
        {activePage === 'activity' && isAdmin && (
          <ActivityPage
            apiRequest={apiRequest}
            technicians={technicians}
            tickets={tickets}
            notify={notify}
            onOpenTicket={openTicketDetails}
          />
        )}
        {/* ---------- employee pages ---------- */}
        {activePage === 'new' && isEmployee && <NewTicketPage formPanel={createPanel} form={form} />}
        {activePage === 'confirm' && isEmployee && (
          <ConfirmPage
            tickets={tickets}
            onConfirm={(ticket, confirmed) => confirmResolution(ticket, confirmed, { openAfter: false })}
            onOpen={openTicketDetails}
          />
        )}
        {activePage === 'updates' && isEmployee && (
          <UpdatesPage
            updates={updates}
            loading={updatesLoading}
            seenAt={seenAt}
            onMarkSeen={markUpdatesSeen}
            onOpen={openTicketById}
          />
        )}
        {activePage === 'help' && isEmployee && <HelpPage onNewTicket={() => setActivePage('new')} />}

        {/* ---------- technician pages ---------- */}
        {activePage === 'queue' && isTechnician && (
          <QueuePage tickets={tickets} onChangeStatus={changeStatus} onOpen={openTicketDetails} onFindFixes={findFixes} />
        )}
        {activePage === 'performance' && isTechnician && (
          <PerformancePage tickets={tickets} onOpen={openTicketDetails} />
        )}
        {activePage === 'knowledge' && (isTechnician || isAdmin) && (
          <KnowledgePage key={kbSeed ? kbSeed.q : 'free'} apiRequest={apiRequest} notify={notify} seed={kbSeed} />
        )}
        {activePage === 'profile' && (
          <ProfilePage user={user} apiRequest={apiRequest} notify={notify} onLogout={logout} />
        )}

        {/* ---------- tickets ---------- */}
        {activePage === 'tickets' && (
          <section className="panel">
            <header className="panel-head">
              <div>
                <h2>{isEmployee ? 'Your requests' : 'All requests'}</h2>
                <p>
                  {isAdmin
                    ? 'Review tickets and manage assignments and status.'
                    : isTechnician
                      ? 'Update the status of tickets assigned to you.'
                      : 'Track the progress of your support requests.'}
                </p>
              </div>
              <div className="head-actions">
                <button className="ghost-button" type="button" onClick={resetFilters}>
                  <Icon name="reset" size={16} /> Reset filters
                </button>
                {isEmployee && (
                  <button className="primary-button" type="button" onClick={() => setActivePage('new')}>
                    <Icon name="plus" size={16} /> New ticket
                  </button>
                )}
              </div>
            </header>

            <div className="toolbar">
              <div className="search-box">
                <Icon name="search" size={16} />
                <input
                  aria-label="Search tickets"
                  placeholder="Search by title, ID, category or technician"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <select aria-label="Filter by priority" value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
                <option value="ALL">All priorities</option>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>{PRIORITY_META[p].label}</option>
                ))}
              </select>
              <select aria-label="Filter by category" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
                <option value="ALL">All categories</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div className="chips status-chips" role="group" aria-label="Status">
              {[['ALL', 'All', tickets.length], ['PENDING', 'Pending', activeCount], ...STATUSES.map((s) => [s, STATUS_META[s].label, count(s)])].map(
                ([k, label, n]) => (
                  <button key={k} type="button" className={statusFilter === k ? 'on' : ''} onClick={() => setStatusFilter(k)}>
                    {label}
                    <b>{n}</b>
                  </button>
                )
              )}
            </div>

            {loading ? (
              <div className="empty-state"><strong>Loading tickets…</strong></div>
            ) : sortedTickets.length === 0 ? (
              <div className="empty-state">
                <strong>No tickets match these filters</strong>
                <span>Reset the filters to see everything again.</span>
                <button className="ghost-button" type="button" onClick={resetFilters}>Reset filters</button>
              </div>
            ) : (
              <>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <SortHead k="ticket_id">Ticket</SortHead>
                        <th>Issue</th>
                        <SortHead k="priority">Priority</SortHead>
                        <th>Status</th>
                        <th>{isAdmin ? 'Assigned to' : 'Technician'}</th>
                        <SortHead k="created_at">Created</SortHead>
                        <th aria-label="Actions" />
                      </tr>
                    </thead>
                    <tbody>
                      {pageTickets.map((ticket) => (
                        <tr key={ticket.ticket_id}>
                          <td><span className="id-chip">#{ticket.ticket_id}</span></td>
                          <td>
                            <button type="button" className="row-title" onClick={() => openTicketDetails(ticket)}>
                              {ticket.title}
                            </button>
                            <small className="table-sub">{ticket.category || 'Uncategorised'}</small>
                          </td>
                          <td><PriorityPill priority={ticket.priority} /></td>
                          <td>
                            {isAdmin || isTechnician ? (
                              <label className="select-pill" style={{ '--c': STATUS_META[ticket.status]?.color }}>
                                <i />
                                <select
                                  aria-label={`Status for ticket ${ticket.ticket_id}`}
                                  value={ticket.status}
                                  disabled={ticket.status === 'CLOSED'}
                                  onChange={(e) => changeStatus(ticket, e.target.value)}
                                >
                                  {STATUSES.filter((s) => s !== 'CLOSED' || ticket.status === 'CLOSED').map((s) => (
                                    <option key={s} value={s} disabled={s === 'ASSIGNED' && ticket.assigned_to == null}>
                                      {STATUS_META[s].label}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            ) : (
                              <StatusPill status={ticket.status} />
                            )}
                          </td>
                          <td>
                            {isAdmin ? (
                              <select
                                className="plain-select"
                                aria-label={`Assign ticket ${ticket.ticket_id}`}
                                value={ticket.assigned_to ?? ''}
                                onChange={(e) =>
                                  updateTicket(ticket, { assigned_to: e.target.value ? Number(e.target.value) : null })
                                }
                              >
                                <option value="">Unassigned</option>
                                {technicians
                                  .filter(
                                    (tech) =>
                                      specsOf(tech).includes(ticket.category) ||
                                      Number(tech.user_id) === Number(ticket.assigned_to)
                                  )
                                  .map((tech) => {
                                    const full =
                                      Number(tech.active_tickets || 0) >= CAPACITY &&
                                      Number(tech.user_id) !== Number(ticket.assigned_to);
                                    return (
                                      <option key={tech.user_id} value={tech.user_id} disabled={full}>
                                        {tech.full_name} ({Number(tech.active_tickets || 0)}/{CAPACITY}){full ? ', full' : ''}
                                      </option>
                                    );
                                  })}
                              </select>
                            ) : ticket.technician_name ? (
                              <div className="person compact">
                                <Avatar name={ticket.technician_name} size={26} />
                                <span>{ticket.technician_name}</span>
                              </div>
                            ) : (
                              <span className="muted">Unassigned</span>
                            )}
                          </td>
                          <td>
                            <span className="when" title={new Date(ticket.created_at).toLocaleString()}>
                              {timeAgo(ticket.created_at)}
                            </span>
                          </td>
                          <td className="actions">
                            <button type="button" className="ghost-button small" onClick={() => openTicketDetails(ticket)}>
                              Details
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <footer className="pager">
                  <span>
                    Showing {(currentPage - 1) * PAGE_SIZE + 1} to {Math.min(currentPage * PAGE_SIZE, sortedTickets.length)} of {sortedTickets.length}
                  </span>
                  <div>
                    <button type="button" className="icon-button" aria-label="Previous page" disabled={currentPage === 1} onClick={() => setPageNum(currentPage - 1)}>
                      <Icon name="chevL" size={16} />
                    </button>
                    <span className="page-count">{currentPage} / {totalPages}</span>
                    <button type="button" className="icon-button" aria-label="Next page" disabled={currentPage === totalPages} onClick={() => setPageNum(currentPage + 1)}>
                      <Icon name="chevR" size={16} />
                    </button>
                  </div>
                </footer>
              </>
            )}
          </section>
        )}
      </main>

      {/* ---------- ticket drawer ---------- */}
      {selectedTicket && (
        <div className="overlay" onClick={closeDetails}>
          <aside className="drawer" role="dialog" aria-modal="true" aria-label="Ticket details" onClick={(e) => e.stopPropagation()}>
            <header className="drawer-head">
              <div>
                <span className="id-chip">#{selectedTicket.ticket_id}</span>
                <h2>{selectedTicket.title}</h2>
                <div className="drawer-pills">
                  <PriorityPill priority={selectedTicket.priority} />
                  <StatusPill status={selectedTicket.status} />
                </div>
              </div>
              <button type="button" className="icon-button" aria-label="Close details" onClick={closeDetails}>
                <Icon name="close" />
              </button>
            </header>

            <div className="drawer-body">
              <dl className="facts">
                <div><dt>Category</dt><dd>{selectedTicket.category || 'Uncategorised'}</dd></div>
                <div><dt>Raised by</dt><dd>{selectedTicket.creator_name || '—'}</dd></div>
                <div><dt>Assigned to</dt><dd>{selectedTicket.technician_name || 'Unassigned'}</dd></div>
                <div><dt>Created</dt><dd>{new Date(selectedTicket.created_at).toLocaleString()}</dd></div>
              </dl>

              <section className="drawer-section">
                <h3>Description</h3>
                <p>{selectedTicket.description || 'No description available.'}</p>
              </section>

              <section className="drawer-section">
                <h3>Resolution notes</h3>
                <p className={selectedTicket.resolution_notes ? '' : 'muted'}>
                  {selectedTicket.resolution_notes || 'No resolution notes yet.'}
                </p>
              </section>

              {isEmployee && selectedTicket.status === 'RESOLVED' && (
                <div className="confirm-box">
                  <h3>Has your issue been resolved?</h3>
                  <p>Read the resolution notes above, then confirm whether the problem is fixed.</p>
                  <div className="confirm-actions">
                    <button className="primary-button" type="button" onClick={() => confirmResolution(selectedTicket, true)}>
                      Yes, it is resolved
                    </button>
                    <button className="ghost-button" type="button" onClick={() => confirmResolution(selectedTicket, false)}>
                      No, still an issue
                    </button>
                  </div>
                </div>
              )}
              {isEmployee && selectedTicket.status === 'CLOSED' && (
                <div className="confirm-box done">
                  <Icon name="check" size={18} />
                  <p><strong>Resolution confirmed.</strong> This ticket is closed.</p>
                </div>
              )}

              <div className="tabs" role="tablist">
                <button type="button" role="tab" aria-selected={detailTab === 'comments'} className={detailTab === 'comments' ? 'on' : ''} onClick={() => setDetailTab('comments')}>
                  <Icon name="chat" size={16} /> Comments <b>{comments.length}</b>
                </button>
                <button type="button" role="tab" aria-selected={detailTab === 'activity'} className={detailTab === 'activity' ? 'on' : ''} onClick={() => setDetailTab('activity')}>
                  <Icon name="history" size={16} /> Activity <b>{history.length}</b>
                </button>
              </div>

              {detailsLoading ? (
                <p className="muted">Loading…</p>
              ) : detailTab === 'comments' ? (
                <>
                  {comments.length === 0 ? (
                    <p className="muted">No comments yet. Start the conversation below.</p>
                  ) : (
                    <ul className="thread">
                      {comments.map((c) => (
                        <li key={c.comment_id}>
                          <Avatar name={c.full_name} size={32} />
                          <div className="bubble">
                            <div className="bubble-head">
                              <strong>{c.full_name}</strong>
                              <span className="tag">{c.role.toLowerCase()}</span>
                              <small>{timeAgo(c.created_at)}</small>
                            </div>
                            <p>{c.comment_text}</p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}

                  <form className="comment-form" onSubmit={addComment}>
                    <label htmlFor="comment-draft">Add a comment</label>
                    <textarea
                      id="comment-draft"
                      rows={3}
                      maxLength={5000}
                      required
                      placeholder="Write an update about this ticket…"
                      value={commentDraft}
                      onChange={(e) => setCommentDraft(e.target.value)}
                    />
                    <button className="primary-button" type="submit" disabled={commentLoading || !commentDraft.trim()}>
                      {commentLoading ? 'Posting…' : 'Post comment'}
                    </button>
                  </form>
                </>
              ) : history.length === 0 ? (
                <p className="muted">No activity recorded yet.</p>
              ) : (
                <ol className="timeline">
                  {history.map((item) => (
                    <li key={item.history_id}>
                      <strong>{item.action.replaceAll('_', ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase())}</strong>
                      {(item.old_value != null || item.new_value != null) && (
                        <p>
                          {item.old_value ?? '—'} <span aria-hidden="true">to</span> {item.new_value ?? ''}
                        </p>
                      )}
                      <small>{item.full_name} ({item.role.toLowerCase()}), {new Date(item.created_at).toLocaleString()}</small>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* ---------- resolution notes dialog ---------- */}
      {resolveDialog && (
        <div className="overlay center" onClick={() => setResolveDialog(null)}>
          <form className="dialog" role="dialog" aria-modal="true" aria-label="Resolution notes" onClick={(e) => e.stopPropagation()} onSubmit={submitResolution}>
            <h2>
              Mark ticket #{resolveDialog.ticket.ticket_id} as {STATUS_META[resolveDialog.status].label.toLowerCase()}
            </h2>
            <p>Resolution notes are required. The employee will read them before confirming the fix.</p>
            <label htmlFor="resolve-notes">What was done to fix it?</label>
            <textarea
              id="resolve-notes"
              rows={4}
              autoFocus
              required
              placeholder="e.g. Reset the router configuration and updated the Wi-Fi driver."
              value={resolveNotes}
              onChange={(e) => setResolveNotes(e.target.value)}
            />
            <div className="dialog-actions">
              <button className="ghost-button" type="button" onClick={() => setResolveDialog(null)}>Cancel</button>
              <button className="primary-button" type="submit" disabled={!resolveNotes.trim()}>Save and update</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default App;
