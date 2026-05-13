import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';

export default function Profile() {
  const { profile } = useAuth();
  const [form, setForm] = useState({ username: '', email: '', password: '' });
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  useEffect(() => {
    if (!profile) return;
    setForm({ username: profile.username || '', email: profile.email || '', password: '' });
  }, [profile?.id]);

  async function onSubmit(e) {
    e.preventDefault();
    setErr('');
    setOk('');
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
      setOk('Profil mis à jour.');
      setForm({ ...form, password: '' });
    } catch (ex) {
      setErr(ex.message);
    }
  }

  if (!profile) return <p className="muted">Connectez-vous pour accéder à votre profil.</p>;

  return (
    <div className="card" style={{ maxWidth: 480 }}>
      <h2>Mon profil</h2>
      <p className="muted">
        Rôle : <span className="badge">{profile.role}</span> · ID : {profile.id}
      </p>
      {err && <div className="alert err">{err}</div>}
      {ok && <div className="alert">{ok}</div>}
      <form onSubmit={onSubmit}>
        <p>
          <label>
            Nom d&apos;utilisateur
            <br />
            <input
              value={form.username}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
              required
            />
          </label>
        </p>
        <p>
          <label>
            Email
            <br />
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              required
            />
          </label>
        </p>
        <p>
          <label>
            Nouveau mot de passe (laisser vide pour ne pas changer)
            <br />
            <input
              type="password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              autoComplete="new-password"
            />
          </label>
        </p>
        <button type="submit" className="btn btn-primary">
          Mettre à jour
        </button>
      </form>
    </div>
  );
}
