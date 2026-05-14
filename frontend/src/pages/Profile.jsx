import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';

export default function Profile() {
  const { profile } = useAuth();
  const [form, setForm] = useState({ username: '', email: '', password: '' });
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setForm({ username: profile.username || '', email: profile.email || '', password: '' });
  }, [profile?.id]);

  async function onSubmit(e) {
    e.preventDefault();
    setErr('');
    setOk('');
    setLoading(true);
    try {
      const body = { username: form.username, email: form.email };
      if (form.password.trim()) body.password = form.password.trim();
      const updated = await api('/auth/profile', { method: 'PUT', body });
      const stored = JSON.parse(localStorage.getItem('profile') || 'null');
      if (stored) {
        localStorage.setItem(
          'profile',
          JSON.stringify({ ...stored, username: updated.username, email: updated.email })
        );
      }
      setOk('Profil mis à jour avec succès.');
      setForm({ ...form, password: '' });
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setLoading(false);
    }
  }

  if (!profile) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '2.5rem' }}>
        <h3>🔒 Accès restreint</h3>
        <p className="muted">Connectez-vous pour gérer votre profil.</p>
      </div>
    );
  }

  const initials = (profile.username || profile.email || '?').slice(0, 2).toUpperCase();

  return (
    <div style={{ maxWidth: 520, margin: '0 auto' }}>
      <div className="card card-elevated" style={{ marginBottom: '1.25rem' }}>
        <div className="row" style={{ gap: '1rem' }}>
          <div
            className="avatar"
            style={{ width: 56, height: 56, fontSize: '1.2rem' }}
          >
            {initials}
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: '1.1rem' }}>{profile.username}</div>
            <div className="muted" style={{ fontSize: '0.85rem' }}>{profile.email}</div>
            <div style={{ marginTop: '0.4rem' }}>
              <span className="badge badge-primary">{profile.role}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Modifier mes informations</h3>
        {err && <div className="alert err">{err}</div>}
        {ok && <div className="alert ok">{ok}</div>}

        <form onSubmit={onSubmit}>
          <div className="field">
            <label htmlFor="p-username">Nom d&apos;utilisateur</label>
            <input
              id="p-username"
              value={form.username}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="p-email">Email</label>
            <input
              id="p-email"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="p-pass">
              Nouveau mot de passe <span className="muted">(facultatif)</span>
            </label>
            <input
              id="p-pass"
              type="password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="Laisser vide pour ne pas changer"
              autoComplete="new-password"
            />
          </div>

          <button type="submit" className="btn btn-primary btn-block" disabled={loading}>
            {loading ? 'Mise à jour…' : 'Enregistrer les modifications'}
          </button>
        </form>
      </div>
    </div>
  );
}
