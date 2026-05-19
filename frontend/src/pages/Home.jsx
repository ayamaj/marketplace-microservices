import { Link } from 'react-router-dom';
import { useAuth } from '../AuthContext.jsx';

const features = [
  {
    icon: '🛍️',
    title: 'Catalogue varié',
    text: 'Parcourez des milliers d’articles par catégorie, recherchez et comparez les offres en un clic.',
  },
  {
    icon: '🛒',
    title: 'Panier & commandes',
    text: 'Ajoutez vos produits favoris, validez en toute simplicité et suivez l’état de vos commandes.',
  },
  {
    icon: '💳',
    title: 'Paiement sécurisé',
    text: 'Réglez vos achats en ligne et téléchargez votre facture depuis votre espace client.',
  },
  {
    icon: '🔔',
    title: 'Notifications en direct',
    text: 'Soyez informé à chaque étape : commande confirmée, paiement reçu, alertes stock pour les vendeurs.',
  },
];

export default function Home() {
  const { profile } = useAuth();

  return (
    <>
      <section className="hero">
        <span className="hero-tag">Boutique en ligne</span>
        <h1>
          Votre marketplace, <br />
          <span className="gradient-text">simple et moderne</span>.
        </h1>
        <p className="hero-lead">
          Achetez, vendez et gérez vos produits sur une plateforme fluide : catalogue interactif,
          panier intelligent, paiements et suivi des commandes — le tout dans une expérience
          pensée pour le client comme pour le vendeur.
        </p>

        <div className="hero-actions">
          <Link to="/catalog" className="btn btn-primary">
            Découvrir le catalogue →
          </Link>
          {!profile ? (
            <Link to="/register" className="btn">
              Créer un compte gratuit
            </Link>
          ) : (
            <Link to="/cart" className="btn">
              Voir mon panier
            </Link>
          )}
        </div>

        <div className="hero-stats">
          <div className="hero-stat">
            <div className="label">Catégories</div>
            <div className="value">5+</div>
          </div>
          <div className="hero-stat">
            <div className="label">Produits</div>
            <div className="value">100+</div>
          </div>
          <div className="hero-stat">
            <div className="label">Paiement</div>
            <div className="value">Sécurisé</div>
          </div>
          <div className="hero-stat">
            <div className="label">Profils</div>
            <div className="value">3</div>
          </div>
        </div>
      </section>

      <section className="section" style={{ marginTop: '2rem' }}>
        <div className="section-header">
          <div>
            <h2 className="section-title">Pourquoi nous choisir ?</h2>
            <p className="section-sub">
              Une expérience d’achat complète, du catalogue à la facture.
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
