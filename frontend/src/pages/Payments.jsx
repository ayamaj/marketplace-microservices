import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';

function statusBadge(status) {
  const s = (status || '').toLowerCase();
  if (s.includes('complet') || s.includes('success') || s.includes('paid'))
    return <span className="badge badge-success">{status}</span>;
  if (s.includes('pending')) return <span className="badge badge-warn">{status}</span>;
  if (s.includes('fail') || s.includes('cancel'))
    return <span className="badge badge-danger">{status}</span>;
  return <span className="badge">{status}</span>;
}

export default function Payments() {
  const { profile } = useAuth();
  const [payments, setPayments] = useState([]);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!profile) return;
    api('/payments/history')
      .then(setPayments)
      .catch((e) => setErr(e.message));
  }, [profile?.id]);

  if (!profile) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '2.5rem' }}>
        <h3>🔒 Connectez-vous</h3>
        <p className="muted">Connectez-vous pour consulter l'historique des paiements.</p>
        <Link to="/login" className="btn btn-primary">Se connecter</Link>
      </div>
    );
  }

  return (
    <div>
      <div className="section-header">
        <div>
          <h2 className="section-title">Historique des paiements</h2>
          <p className="section-sub">
            Tous vos paiements ainsi que leur statut et leur facture.
          </p>
        </div>
        <span className="badge badge-primary">{payments.length}</span>
      </div>

      {err && <div className="alert err">{err}</div>}

      {!payments.length ? (
        <div className="card" style={{ textAlign: 'center', padding: '3rem 1.5rem' }}>
          <div style={{ fontSize: '2.5rem' }}>💳</div>
          <h3 style={{ margin: '0.5rem 0' }}>Aucun paiement</h3>
          <p className="muted">L'historique apparaîtra ici après votre première commande.</p>
        </div>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Paiement</th>
              <th>Commande</th>
              <th>Montant</th>
              <th>Statut</th>
              <th>Méthode</th>
              <th>Date</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {payments.map((p) => (
              <tr key={p.id}>
                <td style={{ fontFamily: 'ui-monospace, monospace', fontSize: '0.78rem' }}>
                  {p.id}
                </td>
                <td style={{ fontFamily: 'ui-monospace, monospace', fontSize: '0.78rem' }}>
                  {p.orderId}
                </td>
                <td style={{ fontWeight: 700 }}>{Number(p.amount).toFixed(2)} TND</td>
                <td>{statusBadge(p.status)}</td>
                <td>{p.paymentMethod}</td>
                <td className="muted" style={{ fontSize: '0.82rem' }}>{p.createdAt}</td>
                <td>
                  <a
                    className="btn btn-sm"
                    href={`/api/payments/${p.id}/invoice`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    📄 Facture
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
