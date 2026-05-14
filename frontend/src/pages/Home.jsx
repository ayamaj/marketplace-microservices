import { Link } from 'react-router-dom';
import { useAuth } from '../AuthContext.jsx';

const features = [
  {
    icon: '⚡',
    title: 'Architecture micro-services',
    text: 'Auth, Produits, Commandes, Paiement et Notifications, chacun avec sa base et son port dédié.',
  },
  {
    icon: '🔌',
    title: 'REST · GraphQL · gRPC',
    text: 'Une passerelle unique expose REST + GraphQL et orchestre les services via gRPC.',
  },
  {
    icon: '📡',
    title: 'Événementiel Kafka',
    text: 'Producteurs/consommateurs Kafka livrés pour le flux commande → paiement → notification.',
  },
  {
    icon: '🛡️',
    title: 'Sécurité JWT',
    text: 'Authentification stateless, rôles client / vendeur / admin et routes protégées.',
  },
];

export default function Home() {
  const { profile } = useAuth();

  return (
    <>
      <section className="hero">
        <span className="hero-tag">Marketplace · Microservices</span>
        <h1>
          Une marketplace moderne, <br />
          <span className="gradient-text">propulsée par des microservices</span>.
        </h1>
        <p className="hero-lead">
          Découvrez un catalogue interactif, gérez vos commandes en temps réel et profitez
          d'une architecture pédagogique combinant REST, GraphQL, gRPC et Kafka — le tout
          dans une interface fluide et professionnelle.
        </p>

        <div className="hero-actions">
          <Link to="/catalog" className="btn btn-primary">
            Explorer le catalogue →
          </Link>
          {!profile ? (
            <Link to="/register" className="btn">
              Créer un compte
            </Link>
          ) : (
            <Link to="/cart" className="btn">
              Mon panier
            </Link>
          )}
        </div>

        <div className="hero-stats">
          <div className="hero-stat">
            <div className="label">Microservices</div>
            <div className="value">6</div>
          </div>
          <div className="hero-stat">
            <div className="label">Protocoles</div>
            <div className="value">4</div>
          </div>
          <div className="hero-stat">
            <div className="label">Bases dédiées</div>
            <div className="value">5</div>
          </div>
          <div className="hero-stat">
            <div className="label">Rôles utilisateurs</div>
            <div className="value">3</div>
          </div>
        </div>
      </section>

      <section className="section" style={{ marginTop: '2rem' }}>
        <div className="section-header">
          <div>
            <h2 className="section-title">Au cœur de la plateforme</h2>
            <p className="section-sub">
              Chaque pièce de l'architecture est isolée, observable et remplaçable.
            </p>
          </div>
        </div>

        <div className="features">
          {features.map((f) => (
            <article key={f.title} className="feature">
              <div className="feature-icon" aria-hidden="true">
                {f.icon}
              </div>
              <h3>{f.title}</h3>
              <p>{f.text}</p>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
