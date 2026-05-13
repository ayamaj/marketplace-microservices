import { Link } from 'react-router-dom';

export default function Home() {
  return (
    <section className="hero">
      <h1>Marketplace microservices</h1>
      <p className="muted">
        Projet pédagogique : API Gateway (REST + GraphQL), gRPC, Kafka, SQLite3, RxDB, JWT.
      </p>
      <div className="row" style={{ marginTop: '1rem' }}>
        <Link to="/catalog" className="btn btn-primary">
          Voir le catalogue
        </Link>
        <Link to="/register" className="btn">
          Créer un compte
        </Link>
      </div>
    </section>
  );
}
