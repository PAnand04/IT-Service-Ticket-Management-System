import { useEffect, useState } from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  Tooltip,
  Legend,
  Title,
} from 'chart.js';
import { Bar, Doughnut } from 'react-chartjs-2';
import './App.css';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  Tooltip,
  Legend,
  Title
);

const API = 'http://localhost:5000/api';

const EMPTY_FORM = {
  title: '',
  description: '',
  category: 'Hardware',
  priority: 'MEDIUM',
};

const STATUSES = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];
const CATEGORIES = ['Hardware', 'Software', 'Network', 'Account Access', 'Other'];
const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

function suggestTicketDetails(title, description) {
  const text = `${title} ${description}`.toLowerCase();

  const rules = [
    {
      category: 'Network',
      keywords: ['wifi', 'wi-fi', 'internet', 'network', 'router', 'vpn', 'connection'],
    },
    {
      category: 'Account Access',
      keywords: ['password', 'login', 'log in', 'locked out', 'account', 'permission', 'access denied'],
    },
    {
      category: 'Hardware',
      keywords: ['laptop', 'keyboard', 'mouse', 'monitor', 'printer', 'battery', 'hardware', 'computer'],
    },
    {
      category: 'Software',
      keywords: ['software', 'application', 'app crash', 'install', 'installation', 'bug', 'error', 'update'],
    },
  ];

  const matchedRule = rules.find((rule) =>
    rule.keywords.some((keyword) => text.includes(keyword))
  );

  const category = matchedRule?.category || 'Other';

  let priority = 'MEDIUM';
  let priorityReason = 'No clear urgency indicators were found.';

  const urgentKeywords = [
    'system down',
    'server down',
    'entire office',
    'all users',
    'business stopped',
    'data loss',
  ];

  const highKeywords = [
    'unable to work',
    'work stopped',
    'cannot work',
    'not working',
    'completely broken',
    'critical error',
  ];

  const lowKeywords = [
    'how to',
    'minor issue',
    'suggestion',
    'general query',
  ];

  if (urgentKeywords.some((keyword) => text.includes(keyword))) {
    priority = 'URGENT';
    priorityReason = 'The description mentions a potentially widespread or critical disruption.';
  } else if (highKeywords.some((keyword) => text.includes(keyword))) {
    priority = 'HIGH';
    priorityReason = 'The description indicates a significant functional problem.';
  } else if (lowKeywords.some((keyword) => text.includes(keyword))) {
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
  const [technicianSearch, setTechnicianSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [form, setForm] = useState(EMPTY_FORM);
  const ticketSuggestions = suggestTicketDetails(
    form.title,
    form.description
  );
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [comments, setComments] = useState([]);
  const [history, setHistory] = useState([]);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [commentDraft, setCommentDraft] = useState('');
  const [commentLoading, setCommentLoading] = useState(false);
  const [technicians, setTechnicians] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);


  const user = session?.user;
  const role = user?.role;
  const isAdmin = role === 'ADMIN';
  const isTechnician = role === 'TECHNICIAN';
  const isEmployee = role === 'EMPLOYEE';

  async function apiRequest(path, options = {}) {
    const response = await fetch(`${API}${path}`, {
      ...options,
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(session?.token
          ? { Authorization: `Bearer ${session.token}` }
          : {}),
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

      if (!response.ok) {
        throw new Error(data.error || 'Login failed.');
      }

      if (!data.token || !data.user) {
        throw new Error('The server returned an incomplete login response.');
      }

      const newSession = { token: data.token, user: data.user };
      localStorage.setItem('supportdesk_session', JSON.stringify(newSession));
      setSession(newSession);
      setLoginForm({ email: '', password: '' });
      setMessage(`Welcome, ${data.user.name}!`);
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
    setError('');
    setMessage('');
    setForm(EMPTY_FORM);
  }

  async function loadTickets() {
    if (!session?.token) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');

    try {
      const data = await apiRequest('/tickets');
      setTickets(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message || 'Could not load tickets.');
    } finally {
      setLoading(false);
    }
  }
  async function loadTechnicians() {
  try {
    const data = await apiRequest('/technicians');
    setTechnicians(data);
  } catch (error) {
    console.error('Unable to load technicians:', error);
  }
}
  async function loadAnalytics() {
  setAnalyticsLoading(true);

  try {
    const data = await apiRequest('/analytics');
    setAnalytics(data);
  } catch (error) {
    console.error('Unable to load analytics:', error);
  } finally {
    setAnalyticsLoading(false);
  }
}
  useEffect(() => {
    if (session?.token) {
      loadTickets();
    } else {
      setTickets([]);
      setLoading(false);
    }
    // Reload when the authenticated session changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.token]);
  useEffect(() => {
    if (session?.user?.role === 'ADMIN') {
      loadTechnicians();
      loadAnalytics();
    } else {
      setAnalytics(null);
    }
  }, [session?.user?.role]);

  async function createTicket(event) {
    event.preventDefault();
    setMessage('');
    setError('');

    try {
      const data = await apiRequest('/tickets', {
        method: 'POST',
        body: JSON.stringify(form),
      });

      setMessage(
        `Ticket #${data.ticketId ?? data.ticket_id ?? ''} created successfully.`
      );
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
      await apiRequest(`/tickets/${ticket.ticket_id}`, {
        method: 'PATCH',
        body: JSON.stringify(changes),
      });

      await loadTickets();

      setSelectedTicket((current) =>
        current?.ticket_id === ticket.ticket_id
          ? { ...current, ...changes }
          : current
      );

setMessage(`Ticket #${ticket.ticket_id} updated successfully.`);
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
    await apiRequest(
      `/tickets/${selectedTicket.ticket_id}/comments`,
      {
        method: 'POST',
        body: JSON.stringify({
          comment_text: commentDraft.trim(),
        }),
      }
    );

    setCommentDraft('');

    await openTicketDetails(selectedTicket);

    setMessage(`Comment added to ticket #${selectedTicket.ticket_id}.`);
  } catch (err) {
    setError(err.message || 'Unable to add the comment.');
  } finally {
    setCommentLoading(false);
  }
}

  async function changeStatus(ticket, newStatus) {
    const changes = { status: newStatus };

    if (
      isTechnician &&
      ['RESOLVED', 'CLOSED'].includes(newStatus)
    ) {
      const notes = window.prompt(
        'Enter resolution notes (required by the system):'
      );

      if (!notes?.trim()) {
        setError('Resolution notes are required to resolve or close a ticket.');
        await loadTickets();
        return;
      }

      changes.resolution_notes = notes.trim();
    }

    await updateTicket(ticket, changes);
  }

  const count = (status) =>
    tickets.filter((ticket) => ticket.status === status).length;

  const activeCount = tickets.filter((ticket) =>
    ['OPEN', 'ASSIGNED', 'IN_PROGRESS'].includes(ticket.status)
  ).length;

  const completedCount = tickets.filter((ticket) =>
    ['RESOLVED', 'CLOSED'].includes(ticket.status)
  ).length;

  const urgentCount = tickets.filter(
    (ticket) => ticket.priority === 'URGENT'
  ).length;

  
const visibleTickets = tickets.filter((ticket) => {
  const matchesStatus =
    statusFilter === 'ALL' ||
    ticket.status === statusFilter;

  const matchesPriority =
    priorityFilter === 'ALL' ||
    ticket.priority === priorityFilter;

  const matchesCategory =
    categoryFilter === 'ALL' ||
    ticket.category === categoryFilter;

  const searchText =
    `${ticket.ticket_id} ${ticket.title} ${
      ticket.description || ''
    } ${ticket.category || ''} ${
      ticket.technician_name || ''
    }`.toLowerCase();

  const matchesSearch = searchText.includes(
    search.toLowerCase()
  );

  return (
    matchesStatus &&
    matchesPriority &&
    matchesCategory &&
    matchesSearch
  );
});
  const filteredTechnicians = technicians.filter((technician) => {
    const name = technician.full_name || technician.name || '';
    const email = technician.email || '';

    return `${name} ${email}`
      .toLowerCase()
      .includes(technicianSearch.toLowerCase());
  });

  const getTechnicianTickets = (technician) =>
    tickets.filter(
      (ticket) =>
        Number(ticket.assigned_to) === Number(technician.user_id)
    );

  const getTechnicianCount = (technician, statuses) =>
    getTechnicianTickets(technician).filter((ticket) =>
      statuses.includes(ticket.status)
    ).length;

  const unassignedCount = tickets.filter(
    (ticket) => ticket.assigned_to == null
  ).length;

  if (!user || !session?.token) {
    return (
      <div className="login-page">
        <div className="login-shell">

          <section className="login-form-side">
            <div className="login-card">
              <div className="login-mobile-brand login-brand-simple">
                <span className="brand-icon">IT</span>
                <div>
                  <strong>SupportDesk</strong>
                  <small>IT SERVICE MANAGEMENT</small>
                </div>
              </div>
              <p className="eyebrow">WELCOME BACK</p>
              <h1>Sign in to your workspace<span>.</span></h1>
              <p className="subtitle">
                Manage your support requests in one place.
              </p>

              {error && <div className="notice error">{error}</div>}

              <form onSubmit={login}>
                <label htmlFor="login-email">Work email</label>
                <div className="login-input-wrap">
                  <span aria-hidden="true">✉</span>
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="username"
                    required
                    placeholder="you@example.com"
                    value={loginForm.email}
                    onChange={(event) =>
                      setLoginForm({ ...loginForm, email: event.target.value })
                    }
                  />
                </div>

                <label htmlFor="login-password">Password</label>
                <div className="login-input-wrap">
                  <span aria-hidden="true">⌑</span>
                  <input
                    id="login-password"
                    type="password"
                    autoComplete="current-password"
                    required
                    placeholder="Enter your password"
                    value={loginForm.password}
                    onChange={(event) =>
                      setLoginForm({ ...loginForm, password: event.target.value })
                    }
                  />
                </div>

                <button
                  className="primary-button login-button"
                  type="submit"
                  disabled={loginLoading}
                >
                  {loginLoading ? 'Signing in...' : 'Sign in to SupportDesk'}
                  {!loginLoading && <span aria-hidden="true">→</span>}
                </button>
              </form>

              <div className="login-security-note">
                <span aria-hidden="true">✦</span>
                <p><strong>Your workspace, securely.</strong><br />Access is based on your assigned role.</p>
              </div>
              <p className="login-footnote">
                IT Support Ticket Management System
              </p>
            </div>
          </section>

          <aside className="login-art-panel" aria-label="SupportDesk branding">
            <div className="network-pattern" aria-hidden="true">
              <svg viewBox="0 0 520 680" preserveAspectRatio="xMidYMid slice">
                <g className="network-lines">
                  <path d="M40 30 L160 120 L280 45 L420 145 L500 35 M40 30 L90 250 L160 120 L250 220 L420 145 L390 330 L500 35 M90 250 L35 430 L180 500 L250 220 L390 330 L500 460 M35 430 L110 620 L180 500 L320 610 L390 330 L500 460 L480 650 M160 120 L190 350 L90 250 M190 350 L250 220 M190 350 L180 500 M250 220 L320 360 L390 330 M320 360 L320 610 M320 360 L500 460" />
                </g>
                <g className="network-nodes">
                  <circle cx="40" cy="30" r="5"/><circle cx="160" cy="120" r="7"/>
                  <circle cx="280" cy="45" r="5"/><circle cx="420" cy="145" r="7"/>
                  <circle cx="500" cy="35" r="5"/><circle cx="90" cy="250" r="7"/>
                  <circle cx="250" cy="220" r="5"/><circle cx="390" cy="330" r="7"/>
                  <circle cx="35" cy="430" r="5"/><circle cx="180" cy="500" r="7"/>
                  <circle cx="320" cy="610" r="5"/><circle cx="500" cy="460" r="7"/>
                  <circle cx="480" cy="650" r="5"/><circle cx="190" cy="350" r="5"/>
                  <circle cx="320" cy="360" r="5"/><circle cx="110" cy="620" r="5"/>
                </g>
              </svg>
            </div>

            <div className="art-brand">
              <div className="art-logo-mark" aria-hidden="true">
                <svg viewBox="0 0 64 64">
                  <path d="M32 5 47 13 57 29 51 46 34 58 17 51 7 35 12 17Z" />
                  <path d="M12 17 28 22 47 13 M7 35 24 32 51 46 M17 51 24 32 32 5 M34 58 35 39 57 29 M28 22 35 39 17 51" />
                  <path d="M22 25c3-5 12-7 17-2 5 5 2 10-4 12l-6 2c-5 2-5 7 0 9 4 2 9 0 12-3" className="logo-swoosh" />
                </svg>
              </div>
              <h2>SupportDesk</h2>
              <p>IT SUPPORT · MADE CLEAR</p>
            </div>

            <div className="art-wave" aria-hidden="true">
              <svg viewBox="0 0 520 180" preserveAspectRatio="none">
                {Array.from({ length: 18 }, (_, i) => (
                  <path
                    key={i}
                    d={`M0 ${90 + i * 1.4} C90 ${20 + i * 2.5}, 130 ${165 - i * 2}, 235 ${90 + i * 1.2} S390 ${15 + i * 2}, 520 ${85 + i * 1.4}`}
                  />
                ))}
              </svg>
            </div>
            <div className="art-caption">
              <span className="caption-dot" />
              <span>One place for every support request.</span>
            </div>
          </aside>
        </div>
      </div>
    );
  }

  const roleLabel = {
    ADMIN: 'Administrator',
    TECHNICIAN: 'Technician',
    EMPLOYEE: 'Employee',
  }[role] || 'User';

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-icon">IT</span>
          <div>
            <strong>SupportDesk</strong>
            <small>Ticket Management</small>
          </div>
        </div>

        <p className="nav-label">WORKSPACE</p>
        <div
          className={`nav-item ${activePage === 'dashboard' ? 'active' : ''}`}
          onClick={() => setActivePage('dashboard')}
          role="button"
          tabIndex={0}
        >
          ▦ &nbsp; Dashboard
        </div>

        <div
          className={`nav-item ${activePage === 'tickets' ? 'active' : ''}`}
          onClick={() => setActivePage('tickets')}
          role="button"
          tabIndex={0}
        >
          ▤ &nbsp; My Tickets
        </div>

        {isAdmin && (
        <div
          className={`nav-item ${activePage === 'technicians' ? 'active' : ''}`}
          onClick={() => setActivePage('technicians')}
          role="button"
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              setActivePage('technicians');
            }
          }}
        >
          👥 &nbsp; Technicians
        </div>
      )}

        <div className="sidebar-note">
          <span className="status-dot" />
          Authenticated session
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <p className="eyebrow">IT OPERATIONS</p>
            <h1>
              {activePage === 'technicians'
                ? 'Technicians'
                : activePage === 'tickets'
                  ? (isEmployee ? 'My Tickets' : 'Ticket Management')
                  : `${roleLabel} Dashboard`}
            </h1>
            <p className="subtitle">
              {isEmployee
                ? 'Create support requests and track your tickets.'
                : isTechnician
                  ? 'Review assigned requests and update their progress.'
                  : 'Monitor requests, assignments and resolution progress.'}
            </p>
          </div>

          <div className="user-actions">
            <div className="user-chip">
              <span className="avatar">
                {(user.name || 'U').charAt(0).toUpperCase()}
              </span>
              <div>
                <strong>{user.name}</strong>
                <small>{roleLabel}</small>
              </div>
            </div>
            <button className="secondary-button" onClick={logout}>
              Log out
            </button>
          </div>
        </header>

        {message && <div className="notice success">{message}</div>}
        {error && <div className="notice error">{error}</div>}
        {activePage === 'dashboard' && (
          <>
        <section className="stats-grid">
          <div className="stat-card">
            <span>{isEmployee ? 'My tickets' : 'Visible tickets'}</span>
            <strong>{tickets.length}</strong>
            <small>Requests available to your role</small>
          </div>
          <div className="stat-card">
            <span>Active tickets</span>
            <strong>{activeCount}</strong>
            <small>Awaiting or in progress</small>
          </div>
          <div className="stat-card">
            <span>Resolved / closed</span>
            <strong>{completedCount}</strong>
            <small>Completed workflow</small>
          </div>
          <div className="stat-card">
            <span>Urgent priority</span>
            <strong>{urgentCount}</strong>
            <small>Requires attention</small>
          </div>
        </section>

        <section className="content-grid">
          {isEmployee && (
            <div className="panel create-panel">
              <div className="panel-heading">
                <div>
                  <h2>Create a ticket</h2>
                  <p>Record a new IT support issue.</p>
                </div>
                <span className="heading-icon">＋</span>
              </div>

              <form onSubmit={createTicket}>
                <label htmlFor="title">Issue title</label>
                <input
                  id="title"
                  required
                  maxLength={150}
                  placeholder="e.g. Laptop Wi-Fi not working"
                  value={form.title}
                  onChange={(event) =>
                    setForm({ ...form, title: event.target.value })
                  }
                />

                <label htmlFor="description">Description</label>
                <textarea
                  id="description"
                  required
                  rows={3}
                  placeholder="Describe the problem..."
                  value={form.description}
                  onChange={(event) =>
                    setForm({ ...form, description: event.target.value })
                  }
                />
                
            <div className="triage-panel">
              <div className="triage-heading">
                <span className="triage-indicator">✦</span>
                <div>
                  <h3>Smart triage suggestions</h3>
                  <p>Rule-based suggestions from your issue description</p>
                </div>
              </div>

              <div className="triage-results">
                <div>
                  <span>Suggested category</span>
                  <strong>{ticketSuggestions.category}</strong>
                  <small>{ticketSuggestions.categoryReason}</small>
                </div>

                <div>
                  <span>Suggested priority</span>
                  <strong>{ticketSuggestions.priority}</strong>
                  <small>{ticketSuggestions.priorityReason}</small>
                </div>
              </div>

              <button
                className="secondary-button triage-apply"
                type="button"
                onClick={() =>
                  setForm((current) => ({
                    ...current,
                    category: ticketSuggestions.category,
                    priority: ticketSuggestions.priority,
                  }))
                }
              >
                Apply suggestions
              </button>
            </div>

                <div className="form-row">
                  <div>
                    <label htmlFor="category">Category</label>
                    <select
                      id="category"
                      value={form.category}
                      onChange={(event) =>
                        setForm({ ...form, category: event.target.value })
                      }
                    >
                      {CATEGORIES.map((item) => (
                        <option key={item} value={item}>{item}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="priority">Priority</label>
                    <select
                      id="priority"
                      value={form.priority}
                      onChange={(event) =>
                        setForm({ ...form, priority: event.target.value })
                      }
                    >
                      {PRIORITIES.map((item) => (
                        <option key={item} value={item}>{item}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <button className="primary-button" type="submit">
                  + Submit ticket
                </button>
              </form>
            </div>
          )}

          <div className="panel analytics-panel">
            <div className="panel-heading">
              <div>
                <h2>Ticket overview</h2>
                <p>Current distribution by status.</p>
              </div>
            </div>

            {[
              { label: 'Open', status: 'OPEN', color: 'blue' },
              { label: 'Assigned', status: 'ASSIGNED', color: 'purple' },
              { label: 'In progress', status: 'IN_PROGRESS', color: 'orange' },
              { label: 'Resolved', status: 'RESOLVED', color: 'green' },
              { label: 'Closed', status: 'CLOSED', color: 'gray' },
            ].map((item) => {
              const value = count(item.status);
              const percentage = tickets.length
                ? (value / tickets.length) * 100
                : 0;

              return (
                <div className="bar-row" key={item.status}>
                  <div className="bar-label">
                    <span>{item.label}</span>
                    <strong>{value}</strong>
                  </div>
                  <div className="bar-track">
                    <div
                      className={`bar-fill ${item.color}`}
                      style={{ width: `${percentage}%` }}
                    />
                  </div>
                </div>
              );
            })}

            <p className="chart-note">
              Statistics reflect the tickets visible to your account.
            </p>
          </div>
        </section>
         </>
)}
        
{activePage === 'dashboard' && isAdmin && (
  <section className="admin-analytics">
    <div className="panel analytics-chart-panel">
      <div className="panel-heading">
        <div>
          <h2>Tickets by Priority</h2>
          <p>Distribution of support requests by urgency.</p>
        </div>
      </div>

      {analyticsLoading ? (
        <p>Loading analytics...</p>
      ) : analytics ? (
        <Doughnut
          data={{
            labels: analytics.byPriority.map((item) => item.priority),
            datasets: [{
              data: analytics.byPriority.map((item) => Number(item.total)),
              backgroundColor: [
                '#94A3B8',
                '#3B82F6',
                '#F59E0B',
                '#EF4444',
              ],
              borderWidth: 2,
            }],
          }}
          options={{
            responsive: true,
            maintainAspectRatio: true,
            plugins: {
              legend: { position: 'bottom' },
            },
          }}
        />
      ) : (
        <p>Analytics are currently unavailable.</p>
      )}
    </div>

    <div className="panel analytics-chart-panel">
      <div className="panel-heading">
        <div>
          <h2>Technician Workload</h2>
          <p>Tickets assigned to each technician.</p>
        </div>
      </div>

      {analyticsLoading ? (
        <p>Loading analytics...</p>
      ) : analytics ? (
        <Bar
          data={{
            labels: analytics.technicianWorkload.map(
              (item) => item.full_name
            ),
            datasets: [{
              label: 'Assigned tickets',
              data: analytics.technicianWorkload.map(
                (item) => Number(item.total)
              ),
              backgroundColor: '#4778F5',
              borderRadius: 6,
            }],
          }}
          options={{
            responsive: true,
            maintainAspectRatio: true,
            scales: {
              y: {
                beginAtZero: true,
                ticks: { precision: 0 },
              },
            },
            plugins: {
              legend: { display: false },
            },
          }}
        />
      ) : (
        <p>Analytics are currently unavailable.</p>
      )}
    </div>
    
<div className="panel analytics-chart-panel">
  <div className="panel-heading">
    <div>
      <h2>Tickets by Category</h2>
      <p>Identify the most common IT support issues.</p>
    </div>
  </div>

  {analyticsLoading ? (
    <p>Loading analytics...</p>
  ) : analytics ? (
    <Bar
      data={{
        labels: analytics.byCategory.map(
          (item) => item.category_name
        ),
        datasets: [{
          label: 'Tickets',
          data: analytics.byCategory.map(
            (item) => Number(item.total)
          ),
          backgroundColor: '#4778F5',
          borderRadius: 6,
        }],
      }}
      options={{
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: true,
        scales: {
          x: {
            beginAtZero: true,
            ticks: { precision: 0 },
          },
        },
        plugins: {
          legend: { display: false },
        },
      }}
    />
  ) : (
    <p>Analytics are currently unavailable.</p>
  )}
</div>

  </section>
)}

{activePage === 'technicians' && isAdmin && (
  <section className="panel technicians-panel">
    <div className="panel-heading">
      <div>
        <h2>Technicians</h2>
        <p>View your support team and monitor assigned workload.</p>
      </div>

      <button
        className="secondary-button"
        type="button"
        onClick={loadTechnicians}
      >
        ↻ Refresh
      </button>
    </div>

    <div className="stats-grid">
      <div className="stat-card">
        <span>Total technicians</span>
        <strong>{technicians.length}</strong>
      </div>

      <div className="stat-card">
        <span>Assigned tickets</span>
        <strong>
          {tickets.filter((ticket) => ticket.assigned_to != null).length}
        </strong>
      </div>

      <div className="stat-card">
        <span>Unassigned tickets</span>
        <strong>{unassignedCount}</strong>
      </div>
    </div>

    <div className="ticket-filters">
      <input
        aria-label="Search technicians"
        placeholder="Search by technician name or email..."
        value={technicianSearch}
        onChange={(event) => setTechnicianSearch(event.target.value)}
      />
    </div>

    {filteredTechnicians.length === 0 ? (
      <p>No technicians found.</p>
    ) : (
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Technician</th>
              <th>Email</th>
              <th>Assigned</th>
              <th>In progress</th>
              <th>Resolved / closed</th>
            </tr>
          </thead>

          <tbody>
            {filteredTechnicians.map((technician) => {
              const assigned = getTechnicianTickets(technician);

              return (
                <tr key={technician.user_id}>
                  <td>
                    <strong>
                      {technician.full_name || technician.name || 'Unnamed'}
                    </strong>
                  </td>
                  <td>{technician.email || '—'}</td>
                  <td>{assigned.length}</td>
                  <td>
                    {getTechnicianCount(technician, ['IN_PROGRESS'])}
                  </td>
                  <td>
                    {getTechnicianCount(technician, ['RESOLVED', 'CLOSED'])}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    )}
  </section>
)}
        {activePage === 'tickets' && (
  <section className="panel tickets-panel">
          <div className="panel-heading">
            <div>
              <h2>{isEmployee ? 'My tickets' : 'Ticket management'}</h2>
              <p>
                {isAdmin
                  ? 'Review tickets and manage assignments and status.'
                  : isTechnician
                    ? 'Update the status of tickets assigned to you.'
                    : 'Track the progress of your support requests.'}
              </p>
            </div>

            <div className="ticket-header-actions">
              <button
                className="secondary-button"
                type="button"
                onClick={() => {
                  setSearch('');
                  setStatusFilter('ALL');
                  setPriorityFilter('ALL');
                  setCategoryFilter('ALL');
                }}
              >
                ↺ Reset filters
              </button>
                      
              <button
                className="secondary-button"
                type="button"
                onClick={loadTickets}
              >
                ↻ Refresh
              </button>
            </div>
          </div>

          <div className="ticket-filters">
            <input
              aria-label="Search tickets"
              placeholder="Search tickets..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="ALL">All statuses</option>
              {STATUSES.map((status) => (
                <option key={status} value={status}>{status.replace('_', ' ')}</option>
              ))}
            </select>
            
            <select
              aria-label="Filter by priority"
              value={priorityFilter}
              onChange={(event) =>
                setPriorityFilter(event.target.value)
              }
            >
              <option value="ALL">All priorities</option>
              {PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>
                  {priority}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(event) =>
                setCategoryFilter(event.target.value)
              }
            >
              <option value="ALL">All categories</option>
              {CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>

          </div>

          {loading ? (
            <p>Loading tickets...</p>
          ) : visibleTickets.length === 0 ? (
            <p>No tickets match your filters.</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Ticket</th>
                    <th>Issue</th>
                    <th>Priority</th>
                    <th>Status</th>
                    <th>Technician</th>
                    {isAdmin && <th>Assign to</th>}
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleTickets.map((ticket) => (
                    <tr key={ticket.ticket_id}>
                      <td>#{ticket.ticket_id}</td>
                      <td>
                        <strong>{ticket.title}</strong>
                        <small className="table-subtitle">
                          {ticket.category || 'Uncategorised'}
                        </small>
                      </td>
                      <td>
                        <span className={`priority ${(ticket.priority || 'medium').toLowerCase()}`}>
                          {ticket.priority}
                        </span>
                      </td>
                      <td>
                        {(isAdmin || isTechnician) ? (
                          <select
                            aria-label={`Status for ticket ${ticket.ticket_id}`}
                            value={ticket.status}
                            onChange={(event) =>
                              changeStatus(ticket, event.target.value)
                            }
                          >
                            {STATUSES.map((status) => (
                              <option key={status} value={status}>
                                {status.replace('_', ' ')}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="status-text">
                            {ticket.status.replace('_', ' ')}
                          </span>
                        )}
                      </td>
                      <td>{ticket.technician_name || 'Unassigned'}</td>
                      {isAdmin && (
                        <td>
                          <select
                            aria-label={`Assign ticket ${ticket.ticket_id}`}
                            value={ticket.assigned_to ?? ''}
                            onChange={(event) =>
                              updateTicket(ticket, {
                                assigned_to: event.target.value
                                  ? Number(event.target.value)
                                  : null,
                              })
                            }
                          >
                            <option value="">Unassigned</option>

                            {technicians.map((technician) => (
                              <option
                                key={technician.user_id}
                                value={technician.user_id}
                              >
                                {technician.full_name}
                            </option>
                            ))}
                          </select>
                        </td>
                      )}
                      <td>
                        <button
                          className="secondary-button"
                          type="button"
                          onClick={() => openTicketDetails(ticket)}
                        >
                          View details
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        
  </section>
)}
        
{activePage === 'tickets' && selectedTicket && (
  <section className="panel ticket-details-panel">
    <div className="panel-heading">
      <div>
        <p className="eyebrow">TICKET DETAILS</p>
        <h2>
          #{selectedTicket.ticket_id} — {selectedTicket.title}
        </h2>
        <p>
          {selectedTicket.category || 'Uncategorised'} ·{' '}
          {selectedTicket.priority} · {selectedTicket.status.replace('_', ' ')}
        </p>
      </div>

      <button
        className="secondary-button"
        type="button"
        onClick={() => {
          setSelectedTicket(null);
          setComments([]);
          setHistory([]);
          setCommentDraft('');
        }}
      >
        Close details
      </button>
    </div>

    {detailsLoading ? (
      <p>Loading ticket details...</p>
    ) : (
      <>
        <div className="ticket-description">
          <h3>Description</h3>
          <p>{selectedTicket.description || 'No description available.'}</p>

          <h3>Resolution notes</h3>
          <p>
            {selectedTicket.resolution_notes || 'No resolution notes yet.'}
          </p>
        </div>

        <div className="details-columns">
          <div className="details-section">
            <h3>Comments ({comments.length})</h3>

            {comments.length === 0 ? (
              <p>No comments yet.</p>
            ) : (
              <div className="activity-list">
                {comments.map((comment) => (
                  <div className="activity-item" key={comment.comment_id}>
                    <strong>{comment.full_name}</strong>
                    <span className="activity-role">{comment.role}</span>
                    <p>{comment.comment_text}</p>
                    <small>
                      {new Date(comment.created_at).toLocaleString()}
                    </small>
                  </div>
                ))}
              </div>
            )}

            <form className="comment-form" onSubmit={addComment}>
              <label htmlFor="comment-draft">Add a comment</label>
              <textarea
                id="comment-draft"
                rows={3}
                maxLength={5000}
                required
                placeholder="Write an update about this ticket..."
                value={commentDraft}
                onChange={(event) => setCommentDraft(event.target.value)}
              />

              <button
                className="primary-button"
                type="submit"
                disabled={commentLoading || !commentDraft.trim()}
              >
                {commentLoading ? 'Adding...' : 'Add comment'}
              </button>
            </form>
          </div>

          <div className="details-section">
            <h3>Activity history ({history.length})</h3>

            {history.length === 0 ? (
              <p>No history recorded yet.</p>
            ) : (
              <div className="activity-list">
                {history.map((item) => (
                  <div className="activity-item" key={item.history_id}>
                    <strong>{item.action.replaceAll('_', ' ')}</strong>
                    <p>
                      {item.old_value == null
                        ? '—'
                        : item.old_value}{' '}
                      {item.old_value != null || item.new_value != null
                        ? '→'
                        : ''}{' '}
                      {item.new_value ?? ''}
                    </p>
                    <small>
                      {item.full_name} · {item.role}
                    </small>
                    <small>
                      {new Date(item.created_at).toLocaleString()}
                    </small>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </>
    )}
  </section>
)}

        <footer>
          IT Support Ticket Management System
        </footer>
      </main>
    </div>
  );
}

export default App;
