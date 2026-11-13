import { useCallback, useEffect, useState } from 'react';
import Icon from '../Icons';
import { Kpi, Empty, Pill, Avatar, Modal, specsOf } from '../ui';
import { C, CATEGORIES, ROLE_META, timeAgo } from '../theme';

const ROLES = ['EMPLOYEE', 'TECHNICIAN', 'ADMIN'];
const BLANK = { full_name: '', email: '', role: 'EMPLOYEE', password: '', is_active: true, categories: [] };

const generatePassword = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%';
  const bytes = crypto.getRandomValues(new Uint32Array(12));
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
};

export default function UsersPage({ apiRequest, currentUser, notify, onChanged }) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [editor, setEditor] = useState(null); // { mode, id, form }
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [showPw, setShowPw] = useState(false);

  const load = useCallback(async () => {
    try {
      setUsers(await apiRequest('/users'));
    } catch (err) {
      notify('error', err.message);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const count = (role) => users.filter((u) => u.role === role).length;
  const inactive = users.filter((u) => !u.is_active).length;

  const shown = users
    .filter((u) => roleFilter === 'ALL' || u.role === roleFilter)
    .filter((u) => `${u.full_name} ${u.email}`.toLowerCase().includes(search.toLowerCase()));

  function openCreate() {
    setFormError('');
    setShowPw(false);
    setEditor({ mode: 'create', form: { ...BLANK } });
  }

  function openEdit(user) {
    setFormError('');
    setShowPw(false);
    setEditor({
      mode: 'edit',
      id: user.user_id,
      isSelf: user.user_id === currentUser.id,
      form: {
        full_name: user.full_name,
        email: user.email,
        role: user.role,
        password: '',
        is_active: user.is_active,
        categories: specsOf(user),
      },
    });
  }

  const setField = (key, value) =>
    setEditor((e) => ({ ...e, form: { ...e.form, [key]: value } }));

  const toggleCategory = (name) =>
    setField(
      'categories',
      editor.form.categories.includes(name)
        ? editor.form.categories.filter((c) => c !== name)
        : [...editor.form.categories, name]
    );

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setFormError('');
    const f = editor.form;
    try {
      if (editor.mode === 'create') {
        await apiRequest('/users', {
          method: 'POST',
          body: JSON.stringify({
            full_name: f.full_name,
            email: f.email,
            role: f.role,
            password: f.password,
            categories: f.role === 'TECHNICIAN' ? f.categories : [],
          }),
        });
        notify('success', `${f.full_name} was added as ${ROLE_META[f.role].label.toLowerCase()}.`);
      } else {
        const body = {
          full_name: f.full_name,
          email: f.email,
          is_active: f.is_active,
          ...(editor.isSelf ? {} : { role: f.role }),
          ...(f.role === 'TECHNICIAN' ? { categories: f.categories } : {}),
          ...(f.password ? { password: f.password } : {}),
        };
        await apiRequest(`/users/${editor.id}`, { method: 'PATCH', body: JSON.stringify(body) });
        notify('success', `${f.full_name} was updated.`);
      }
      setEditor(null);
      await load();
      onChanged();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(user) {
    try {
      await apiRequest(`/users/${user.user_id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !user.is_active }),
      });
      notify('success', `${user.full_name} was ${user.is_active ? 'deactivated' : 'reactivated'}.`);
      await load();
      onChanged();
    } catch (err) {
      notify('error', err.message);
    }
  }

  const activityText = (u) =>
    u.role === 'TECHNICIAN'
      ? `${u.active_tickets} active, ${u.resolved_tickets} done`
      : u.role === 'EMPLOYEE'
        ? `${u.tickets_created} raised`
        : '—';

  return (
    <>
      <section className="kpi-row">
        <Kpi label="Total users" value={users.length} hint="Everyone with an account" color={C.teal} />
        <Kpi label="Employees" value={count('EMPLOYEE')} hint="Can raise tickets" color={C.sky} />
        <Kpi label="Technicians" value={count('TECHNICIAN')} hint="Resolve assigned tickets" color={C.cyan} />
        <Kpi label="Administrators" value={count('ADMIN')} hint="Full access" color={C.violet} />
        <Kpi label="Deactivated" value={inactive} hint="Cannot sign in" color={C.slate} />
      </section>

      <section className="panel">
        <header className="panel-head">
          <div>
            <h2>User directory</h2>
            <p>{shown.length} of {users.length} users shown</p>
          </div>
          <button type="button" className="primary-button" onClick={openCreate}>
            <Icon name="userPlus" size={16} /> Add user
          </button>
        </header>

        <div className="toolbar">
          <div className="search-box">
            <Icon name="search" size={16} />
            <input
              aria-label="Search users"
              placeholder="Search by name or email"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="chips" role="group" aria-label="Role">
            {[['ALL', 'Everyone'], ...ROLES.map((r) => [r, `${ROLE_META[r].label}s`])].map(([k, label]) => (
              <button key={k} type="button" className={roleFilter === k ? 'on' : ''} onClick={() => setRoleFilter(k)}>
                {label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <Empty title="Loading users…" />
        ) : shown.length === 0 ? (
          <Empty title="No users match" text="Try a different search or role filter." />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Role</th>
                  <th>Specialisations</th>
                  <th>Activity</th>
                  <th>Status</th>
                  <th>Joined</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {shown.map((u) => {
                  const isSelf = u.user_id === currentUser.id;
                  return (
                    <tr key={u.user_id} className={u.is_active ? '' : 'row-muted'}>
                      <td>
                        <div className="person">
                          <Avatar name={u.full_name} />
                          <div>
                            <strong>{u.full_name}{isSelf && <span className="you">You</span>}</strong>
                            <small>{u.email}</small>
                          </div>
                        </div>
                      </td>
                      <td><Pill color={ROLE_META[u.role].color}>{ROLE_META[u.role].label}</Pill></td>
                      <td>
                        <div className="tag-list">
                          {u.role !== 'TECHNICIAN' ? (
                            <span className="muted">—</span>
                          ) : specsOf(u).length ? (
                            specsOf(u).map((s) => <span key={s} className="tag">{s}</span>)
                          ) : (
                            <Pill color={C.coral}>None set</Pill>
                          )}
                        </div>
                      </td>
                      <td className="when">{activityText(u)}</td>
                      <td>
                        <Pill color={u.is_active ? C.jade : C.slate}>{u.is_active ? 'Active' : 'Deactivated'}</Pill>
                      </td>
                      <td className="when" title={u.created_at ? new Date(u.created_at).toLocaleString() : ''}>
                        {u.created_at ? timeAgo(u.created_at) : '—'}
                      </td>
                      <td className="actions">
                        <button type="button" className="ghost-button small" onClick={() => openEdit(u)}>
                          <Icon name="edit" size={14} /> Edit
                        </button>
                        <button
                          type="button"
                          className="ghost-button small"
                          disabled={isSelf}
                          title={isSelf ? 'You cannot deactivate your own account' : ''}
                          onClick={() => toggleActive(u)}
                        >
                          {u.is_active ? 'Deactivate' : 'Reactivate'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editor && (
        <Modal
          wide
          title={editor.mode === 'create' ? 'Add a user' : 'Edit user'}
          subtitle={
            editor.mode === 'create'
              ? 'Create an account and share the password with them securely.'
              : 'Changes apply the next time this person makes a request.'
          }
          onClose={() => setEditor(null)}
        >
          <form onSubmit={save}>
            {formError && <div className="notice error">{formError}</div>}

            <div className="form-row">
              <div>
                <label htmlFor="u-name">Full name</label>
                <input id="u-name" required minLength={2} maxLength={100} value={editor.form.full_name} onChange={(e) => setField('full_name', e.target.value)} />
              </div>
              <div>
                <label htmlFor="u-email">Email</label>
                <input id="u-email" type="email" required maxLength={150} value={editor.form.email} onChange={(e) => setField('email', e.target.value)} />
              </div>
            </div>

            <div className="form-row">
              <div>
                <label htmlFor="u-role">Role</label>
                <select id="u-role" value={editor.form.role} disabled={editor.isSelf} onChange={(e) => setField('role', e.target.value)}>
                  {ROLES.map((r) => (
                    <option key={r} value={r}>{ROLE_META[r].label}</option>
                  ))}
                </select>
                {editor.isSelf && <small className="field-hint">You cannot change your own role.</small>}
              </div>
              <div>
                <label htmlFor="u-pw">{editor.mode === 'create' ? 'Password' : 'Reset password (optional)'}</label>
                <div className="pw-row">
                  <input
                    id="u-pw"
                    type={showPw ? 'text' : 'password'}
                    autoComplete="new-password"
                    required={editor.mode === 'create'}
                    minLength={8}
                    maxLength={72}
                    placeholder={editor.mode === 'create' ? 'At least 8 characters' : 'Leave blank to keep current'}
                    value={editor.form.password}
                    onChange={(e) => setField('password', e.target.value)}
                  />
                  <button type="button" className="ghost-button small" onClick={() => { setField('password', generatePassword()); setShowPw(true); }}>
                    <Icon name="key" size={14} /> Generate
                  </button>
                </div>
              </div>
            </div>

            {editor.form.role === 'TECHNICIAN' && (
              <>
                <label>Specialisations</label>
                <p className="field-hint">Tickets are only auto-assigned to technicians who cover their category.</p>
                <div className="choice-grid">
                  {CATEGORIES.map((c) => (
                    <label key={c} className={`choice ${editor.form.categories.includes(c) ? 'on' : ''}`}>
                      <input type="checkbox" checked={editor.form.categories.includes(c)} onChange={() => toggleCategory(c)} />
                      {c}
                    </label>
                  ))}
                </div>
              </>
            )}

            {editor.mode === 'edit' && !editor.isSelf && (
              <label className="switch-row">
                <input type="checkbox" checked={editor.form.is_active} onChange={(e) => setField('is_active', e.target.checked)} />
                <span>
                  <strong>Account active</strong>
                  <small>Deactivated users cannot sign in and are logged out on their next request.</small>
                </span>
              </label>
            )}

            <div className="dialog-actions">
              <button type="button" className="ghost-button" onClick={() => setEditor(null)}>Cancel</button>
              <button type="submit" className="primary-button" disabled={saving}>
                {saving ? 'Saving…' : editor.mode === 'create' ? 'Create user' : 'Save changes'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
