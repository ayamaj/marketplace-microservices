# Marketplace E-commerce — Architecture microservices

Projet pédagogique aligné sur un cahier des charges SoA & microservices : **REST**, **GraphQL** (via la passerelle), **gRPC** (Protobuf), **Kafka** (code fourni, broker optionnel), **SQLite3** par service, **RxDB** pour Paiement et Notifications, **JWT**, frontend **React**.

## Architecture

```mermaid
flowchart TB
  subgraph client
    FE[Frontend React]
  end
  FE --> GW[API Gateway Express + Apollo]
  GW -->|REST proxy| A[Auth :3001]
  GW -->|REST proxy| P[Product :3002]
  GW -->|REST proxy| O[Order :3003]
  GW -->|REST proxy| Pay[Payment :3004]
  GW -->|REST proxy| N[Notification :3005]
  GW -->|gRPC| Ag[Auth gRPC :50051]
  GW -->|gRPC| Pg[Product gRPC :50052]
  O -.->|Kafka order.created| K[(Kafka *)]
  Pay -.->|consume| K
  Pay -.->|Kafka payment.completed| K
  N -.->|consume| K
  Pr[Product] -.->|stock.updated product.updated| K
  A -.->|account.created| K
```

\* Kafka est **optionnel** : le code des producteurs/consommateurs est livré et tolère l'absence du broker. Sans Kafka, le flux REST/gRPC fonctionne entièrement (paiement REST direct, statut commande manuel via API).

Chaque microservice possède sa propre base (SQLite pour Auth / Product / Order ; RxDB en mémoire pour Payment et Notification, conformément au sujet).

## Prérequis

- **Node.js 18+** (recommandé 20+)

Aucune autre dépendance système n'est nécessaire.

## Installation

```bash
npm install          # installe concurrently à la racine
npm run install:all  # installe les 7 sous-projets
```

## Lancer tout d'un coup (recommandé)

À la racine, **une seule commande** :

```bash
npm run dev
```

Cela lance auth, product, order, payment, notification, gateway et frontend en parallèle via `concurrently`.

Variante backend seulement (sans Vite) : `npm run dev:backend`.

## Lancer les services séparément (alternative)

Dans des terminaux séparés, avec le même `JWT_SECRET` pour Auth et Gateway si vous le changez :

1. `cd auth-service && npm start` — REST 3001, gRPC 50051  
2. `cd product-service && npm start` — REST 3002, gRPC 50052  
3. `cd order-service && npm start` — REST 3003, gRPC 50053  
4. `cd payment-service && npm start` — REST 3004, gRPC 50054  
5. `cd notification-service && npm start` — REST 3005, gRPC 50055  
6. `cd api-gateway && npm start` — REST + proxy + GraphQL **8080**  
7. `cd frontend && npm run dev` — UI **5173** (proxy `/api` → gateway)

Ouvrir ensuite **http://localhost:5173**.

Variables utiles :

| Variable | Défaut | Rôle |
|----------|--------|------|
| `JWT_SECRET` | `dev-secret-change-in-production` | Auth + passerelle |
| `KAFKA_BROKERS` | `localhost:9092` | Producteurs / consommateurs (optionnel) |
| `PORT` | par service | Port REST de chaque MS |
| `GRPC_PORT` | par service | Port gRPC |

## Kafka (optionnel)

Le code Kafka est inclus dans tous les services concernés. Pour activer le flux événementiel
complet (paiement automatique sur `order.created`, statut `paid` sur `payment.completed`,
notifications), démarrez n'importe quel broker Kafka sur `localhost:9092` (Kafka natif, broker cloud, etc.) avec **auto-création des topics activée**. Les services se connecteront automatiquement.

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
- Kafka non démarré localement ; code Kafka livré et activable dès qu'un broker est joignable.
