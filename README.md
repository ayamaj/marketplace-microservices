# Marketplace E-commerce

Plateforme de **boutique en ligne** : catalogue, panier, commandes, paiements et notifications — avec interface **React** pour clients, vendeurs et administrateurs.

> Projet technique (SoA & microservices, Dr. Salah Gontara) : **REST**, **GraphQL**, **gRPC**, **Kafka**, bases **SQLite3** / **RxDB**, **JWT**. L’API Gateway orchestre Auth, Product, Order, Cart, Payment et Notification.

## Architecture

```mermaid
flowchart TB
  subgraph client
    FE[Frontend React]
  end
  FE --> GW[API Gateway :8080<br/>REST + GraphQL]
  GW -->|gRPC| Ag[Auth :50051]
  GW -->|gRPC| Pg[Product :50052]
  GW -->|gRPC| Og[Order + Cart :50053]
  GW -->|gRPC| Payg[Payment :50054]
  GW -->|gRPC| Ng[Notification :50055]
  GW -.->|HTTP legacy| A[Auth profil]
  GW -.->|HTTP legacy| Pr[Catégories / uploads]
  O[Order MS] -.->|gRPC stock| Pg
  O -->|order.created| K[(Kafka :9092)]
  Payg -->|payment.completed| K
  K --> Payg
  K --> Ng[Notification]
  Pg -->|stock.low| K
  Ag -->|account.created| K
```

Sans Docker : `npm run dev`. Avec Docker : `npm run dev:full` ou `npm run dev:kafka`.

Chaque microservice possède sa propre base (SQLite pour Auth / Product / Order ; RxDB en mémoire pour Payment et Notification, conformément au sujet).

## Prérequis

- **Node.js 18+** (recommandé 20+)
- **Docker Desktop** (optionnel — uniquement pour Kafka avec `npm run dev:full` ou `npm run dev:kafka`)

## Installation

```bash
npm install          # installe concurrently à la racine
npm run install:all  # installe les 7 sous-projets
```

## Lancer tout d'un coup (recommandé)

**Sans Docker (recommandé sur votre machine)** :

```bash
npm run dev
```

Kafka est **désactivé** : aucune erreur `ECONNREFUSED`. Le flux métier reste complet via **REST** (paiement automatique après commande, notifications).

**Avec Kafka via Docker** (si Docker Desktop est démarré) :

```bash
npm run dev:full
```

Tente Docker + Kafka ; en cas d’échec, bascule automatiquement sur `npm run dev` (sans broker).

Ou manuellement :

```bash
npm run kafka:up
npm run dev:kafka
```

Variante backend seulement : `npm run dev:backend`.

## Lancer les services séparément (alternative)

Dans des terminaux séparés, avec le même `JWT_SECRET` pour Auth et Gateway si vous le changez :

1. `cd auth-service && npm start` — REST 3001, gRPC 50051  
2. `cd product-service && npm start` — REST 3002, gRPC 50052  
3. `cd order-service && npm start` — REST 3003, gRPC 50053  
4. `cd payment-service && npm start` — REST 3004, gRPC 50054  
5. `cd notification-service && npm start` — REST 3005, gRPC 50055  
6. `cd api-gateway && npm start` — REST (gRPC) + GraphQL **8080**  
7. `cd frontend && npm run dev` — UI **5173** (proxy `/api` → gateway)

Ouvrir ensuite **http://localhost:5173**.

Variables utiles :

| Variable | Défaut | Rôle |
|----------|--------|------|
| `JWT_SECRET` | `dev-secret-change-in-production` | Auth + passerelle |
| `KAFKA_ENABLED` | `false` (dans `npm run dev`) | Activer : `true` (`npm run dev:kafka`) |
| `KAFKA_BROKERS` | `localhost:9092` | Broker Kafka |
| `PORT` | par service | Port REST de chaque MS |
| `GRPC_PORT` | par service | Port gRPC |

## Kafka

**Sans Docker** : rien à faire. `npm run dev` désactive Kafka ; le paiement et les notifications passent par **REST** (déjà implémenté dans les microservices).

**Sans Docker (Kafka natif Windows)** — prérequis : **Java 17+** (`java -version`) :

```bash
npm run kafka:up      # télécharge Kafka 4.0.2 dans tools/kafka/ + démarre localhost:9092
npm run kafka:wait    # attend que le broker réponde (optionnel)
npm run dev:kafka     # microservices avec KAFKA_ENABLED=true
```

Tout-en-un :

```bash
npm run dev:full      # kafka:up natif → puis dev:kafka (fallback REST si échec)
```

Arrêter Kafka natif : `npm run kafka:down`

Logs : `tools/kafka/kafka.log`

**Avec Docker** (alternative) :

```bash
npm run kafka:docker:up
npm run dev:kafka
```

## Flux métier Kafka (résumé, quand le broker est présent)

1. Le client valide le panier → `order-service` **décrémente le stock** de chaque article via le **gRPC** de `product-service` (rollback si un stock est insuffisant), crée la commande et publie **`order.created`**.  
2. `payment-service` consomme `order.created`, enregistre un paiement (RxDB) et publie **`payment.completed`**.  
3. `order-service` consomme `payment.completed` et passe la commande au statut **`paid`**.  
4. `notification-service` consomme notamment `order.created`, `payment.completed`, `stock.low`, `account.created` et journalise les notifications (RxDB + logs console).

Sans Kafka, le décrément de stock fonctionne toujours (gRPC), seul l'enchaînement événementiel n'est pas automatique : vous pouvez exécuter le flux manuellement via `POST /payments` et `PUT /orders/:id`.

## Documentation détaillée

- [Cahier des charges](docs/CAHIER_DES_CHARGES.md)  
- [Architecture (diagrammes Mermaid)](docs/ARCHITECTURE.md)  
- [Endpoints REST](docs/REST.md)  
- [GraphQL](docs/GRAPHQL.md)  
- [Topics Kafka](docs/KAFKA.md)  
- [Bases de données](docs/DATABASES.md)  
- [Collaboration GitHub](CONTRIBUTING.md)  
- Tests REST manuels : [`tests/marketplace.http`](tests/marketplace.http) (REST Client / Thunder Client)  
- Collection Postman : [`tests/marketplace.postman_collection.json`](tests/marketplace.postman_collection.json)  
- Fichiers Protobuf : dossier [`proto/`](proto/)

## Données de démo

Avec la pile démarrée (`npm run dev`), dans un autre terminal :

```bash
npm run seed
```

Crée trois comptes (admin / seller / client), 5 catégories et 5 produits prêts à tester.

| Compte | Email | Mot de passe |
|--------|-------|---------------|
| Admin | admin@local.test | admin123 |
| Vendeur | seller@local.test | seller123 |
| Client | client@local.test | client123 |

## Tests automatisés

```bash
npm run test:smoke
```

Exécute 19 assertions bout-en-bout : health, auth, création de produit, panier, commande,
décrément de stock via gRPC, rollback si stock insuffisant, historique, GraphQL,
notifications REST.

## Livrables pédagogiques

- Code multi-dossiers conforme à la structure demandée  
- Contrats gRPC (`proto/`)  
- README d'installation (ce fichier)  
- Documentation REST / GraphQL / Kafka / Architecture / Cahier des charges dans `docs/`  
- Tests REST (Postman + `.http`) dans `tests/`  
- Scripts utilitaires dans `scripts/` (`seed`, `smoke-test`)  
- Schéma d'architecture (Mermaid)

## Limitations assumées (MVP)

- Paiement simulé (toujours « completed »).  
- Emails de notification simulés (journalisation + stockage RxDB).  
- RxDB en mémoire : les paiements et notifications sont perdus au redémarrage.  
- Les rôles d'inscription « admin » sont acceptés à des fins de démo uniquement.  
- Catégories produits et upload d’images : proxy HTTP legacy (pas de RPC dédié dans `.proto`).
- Profil utilisateur détaillé : proxy HTTP vers `auth-service` pour `/auth/profile`.
