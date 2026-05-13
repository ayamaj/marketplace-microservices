import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';

export default function Payments() {
  const { profile } = useAuth();
  const [payments, setPayments] = useState([]);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!profile) return;
    api('/payments/history').then(setPayments).catch((e) => setErr(e.message));
  }, [profile?.id]);

  if (!profile) return <p className="muted">Connectez-vous pour voir l’historique paiements.</p>;

  return (
    <div>
      <h2>Historique paiements</h2>
      {err && <div className="alert err">{err}</div>}
      <table className="card">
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
              <td style={{ fontSize: '0.8rem' }}>{p.id}</td>
              <td style={{ fontSize: '0.8rem' }}>{p.orderId}</td>
              <td>{p.amount}</td>
              <td>
                <span className="badge">{p.status}</span>
              </td>
              <td>{p.paymentMethod}</td>
              <td>{p.createdAt}</td>
              <td>
                <a
                  className="btn"
                  href={`/api/payments/${p.id}/invoice`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Facture
                </a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
