import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../AuthContext.jsx';

export default function Login() {
  const { login } = useAuth();
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');

  async function onSubmit(e) {
    e.preventDefault();
    setErr('');
    try {
      await login(email, password);
      nav('/');
    } catch (ex) {
      setErr(ex.message);
    }
  }

  return (
    <div className="card" style={{ maxWidth: 420 }}>
      <h2>Connexion</h2>
      {err && <div className="alert err">{err}</div>}
      <form onSubmit={onSubmit}>
        <p>
          <label>
            Email
            <br />
            <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required />
          </label>
        </p>
        <p>
          <label>
            Mot de passe
            <br />
            <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" required />
          </label>
        </p>
        <button className="btn btn-primary" type="submit">
          Se connecter
        </button>
      </form>
      <p className="muted">
        Pas de compte ? <Link to="/register">Inscription</Link>
      </p>
    </div>
  );
}
