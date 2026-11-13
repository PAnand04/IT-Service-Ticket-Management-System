import { useState } from 'react';
import Icon from '../Icons';
import { Avatar, Pill } from '../ui';
import { C, ROLE_META } from '../theme';

const score = (pw) =>
  [pw.length >= 8, /[a-z]/.test(pw) && /[A-Z]/.test(pw), /\d/.test(pw), /[^A-Za-z0-9]/.test(pw)].filter(Boolean).length;
const STRENGTH = [
  ['Too weak', C.coral],
  ['Weak', C.coral],
  ['Fair', C.amber],
  ['Good', C.cyan],
  ['Strong', C.jade],
];

export default function ProfilePage({ user, apiRequest, notify, onLogout }) {
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const meta = ROLE_META[user.role] || ROLE_META.EMPLOYEE;
  const strength = form.next ? score(form.next) : 0;

  async function submit(event) {
    event.preventDefault();
    setError('');
    if (form.next !== form.confirm) return setError('The new passwords do not match.');
    if (form.next.length < 8) return setError('Use at least 8 characters.');
    setSaving(true);
    try {
      await apiRequest('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ current_password: form.current, new_password: form.next }),
      });
      setForm({ current: '', next: '', confirm: '' });
      notify('success', 'Your password was updated.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="profile-grid">
      <section className="panel profile-card">
        <Avatar name={user.name} size={72} />
        <h2>{user.name}</h2>
        <p>{user.email}</p>
        <Pill color={meta.color}>{meta.label}</Pill>
        <button type="button" className="ghost-button wide" onClick={onLogout}>
          <Icon name="logout" size={16} /> Sign out
        </button>
      </section>

      <section className="panel">
        <header className="panel-head">
          <div>
            <h2>Change password</h2>
            <p>Use a password you do not use anywhere else.</p>
          </div>
        </header>

        <form onSubmit={submit} className="narrow-form">
          {error && <div className="notice error">{error}</div>}

          <label htmlFor="pw-current">Current password</label>
          <input id="pw-current" type="password" autoComplete="current-password" required value={form.current} onChange={(e) => setForm({ ...form, current: e.target.value })} />

          <label htmlFor="pw-new">New password</label>
          <input id="pw-new" type="password" autoComplete="new-password" required minLength={8} maxLength={72} value={form.next} onChange={(e) => setForm({ ...form, next: e.target.value })} />
          {form.next && (
            <div className="strength" style={{ '--c': STRENGTH[strength][1] }}>
              <div className="strength-bars">
                {[1, 2, 3, 4].map((n) => (
                  <i key={n} className={n <= strength ? 'on' : ''} />
                ))}
              </div>
              <span>{STRENGTH[strength][0]}</span>
            </div>
          )}

          <label htmlFor="pw-confirm">Confirm new password</label>
          <input id="pw-confirm" type="password" autoComplete="new-password" required value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} />

          <button className="primary-button" type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Update password'}
          </button>
        </form>
      </section>
    </div>
  );
}
