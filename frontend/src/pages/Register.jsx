import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext.jsx';

export default function Register() {
  const { register } = useAuth();
  const nav = useNavigate();
  const [form, setForm] = useState({
    username: '',
    email: '',
    password: '',
    role: 'client',
  });
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [loading, setLoading] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setErr('');
    setOk('');
    setLoading(true);
    try {
      await register(form);
      setOk('Compte créé avec succès ! Redirection en cours…');
      setTimeout(() => nav('/login'), 900);
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="form-card">
      <h2>Créer un compte ✨</h2>
      <p className="subtitle">Rejoignez la marketplace en quelques secondes.</p>

      {err && <div className="alert err">{err}</div>}
      {ok && <div className="alert ok">{ok}</div>}

      <form onSubmit={onSubmit}>
        <div className="field">
          <label htmlFor="username">Nom d&apos;utilisateur</label>
          <input
            id="username"
            value={form.username}
            onChange={(e) => setForm({ ...form, username: e.target.value })}
            placeholder="Votre pseudo"
            required
          />
        </div>

        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="vous@exemple.com"
            required
          />
        </div>

        <div className="field">
          <label htmlFor="password">Mot de passe</label>
          <input
            id="password"
            type="password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            placeholder="••••••••"
            required
          />
        </div>

        <div className="field">
          <label htmlFor="role">Rôle</label>
          <select
            id="role"
            value={form.role}
            onChange={(e) => setForm({ ...form, role: e.target.value })}
          >
            <option value="client">Client</option>
            <option value="seller">Vendeur</option>
            <option value="admin">Administrateur (démo)</option>
          </select>
        </div>

        <button className="btn btn-primary btn-block" type="submit" disabled={loading}>
          {loading ? 'Création…' : 'Créer le compte'}
        </button>
      </form>

      <hr className="divider" />

      <p className="muted" style={{ textAlign: 'center', margin: 0 }}>
        Déjà inscrit ? <Link to="/login">Connexion</Link>
      </p>
    </div>
  );
}
