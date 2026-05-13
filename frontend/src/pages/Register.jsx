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

  async function onSubmit(e) {
    e.preventDefault();
    setErr('');
    setOk('');
    try {
      await register(form);
      setOk('Compte créé. Vous pouvez vous connecter.');
      setTimeout(() => nav('/login'), 800);
    } catch (ex) {
      setErr(ex.message);
    }
  }

  return (
    <div className="card" style={{ maxWidth: 480 }}>
      <h2>Inscription</h2>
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
            Mot de passe
            <br />
            <input
              type="password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              required
            />
          </label>
        </p>
        <p>
          <label>
            Rôle
            <br />
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              <option value="client">Client</option>
              <option value="seller">Vendeur</option>
              <option value="admin">Administrateur (démo)</option>
            </select>
          </label>
        </p>
        <button className="btn btn-primary" type="submit">
          Créer le compte
        </button>
      </form>
      <p className="muted">
        Déjà inscrit ? <Link to="/login">Connexion</Link>
      </p>
    </div>
  );
}
