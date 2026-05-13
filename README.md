# Marketplace E-commerce — Architecture microservices

Projet pédagogique aligné sur un cahier des charges SoA & microservices : REST, GraphQL (via la passerelle), gRPC (Protobuf), Kafka, SQLite3 par service, RxDB pour Paiement et Notifications, JWT, frontend React.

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
  GW -->|gRPC| Ag[Auth gRPC :50051]
  GW -->|gRPC| Pg[Product gRPC :50052]
  O -->|Kafka order.created| K[(Kafka)]
  Pay -->|consume| K
  Pay -->|Kafka payment.completed| K
  N[Notification gRPC :50055] -->|consume| K
  Pr[Product] -->|stock.updated product.updated| K
  A -->|account.created| K
```

Chaque microservice possède sa propre base (SQLite pour Auth / Product / Order ; RxDB en mémoire pour Payment et Notification, conformément au sujet).

## Prérequis

- Node.js 18+
- Docker Desktop (pour Kafka + Zookeeper)

## Démarrage Kafka

À la racine du dépôt :

```bash
docker compose up -d
```

(ou `npm run kafka:up`). Les services Node utilisent par défaut `KAFKA_BROKERS=localhost:9092`.

## Installation

```bash
npm install        # installe concurrently à la racine
npm run install:all  # installe les 7 sous-projets
```

## Lancer tout d’un coup (recommandé)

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
5. `cd notification-service && npm start` — gRPC 50055  
6. `cd api-gateway && npm start` — REST + proxy + GraphQL **8080**  
7. `cd frontend && npm run dev` — UI **5173** (proxy `/api` → gateway)

## Stack complète en Docker (optionnel)

`docker-compose.yml` inclut tous les microservices, la passerelle, le frontend et Kafka via le **profil `full`** :

```bash
docker compose --profile full up -d --build
```

Frontend : `http://localhost:5173` (servi par Nginx). Sans `--profile full`, seuls Zookeeper + Kafka démarrent (pratique pour développer en local + Kafka conteneurisé).

Variables utiles (exemples) :

| Variable | Défaut | Rôle |
|----------|--------|------|
| `JWT_SECRET` | `dev-secret-change-in-production` | Auth + secours Gateway |
| `KAFKA_BROKERS` | `localhost:9092` | Tous les producteurs / consommateurs |
| `PORT` | par service | Port REST de chaque MS |
| `GRPC_PORT` | par service | Port gRPC |

Sous Docker, les microservices conteneurisés utiliseraient `kafka:29092` comme broker (non inclus ici en Node local ; le `docker-compose` expose `localhost:9092` pour le développement sur la machine hôte).

## Flux métier Kafka (résumé)

1. Le client valide le panier → `order-service` **décrémente le stock** de chaque article via le **gRPC** de `product-service` (rollback si un stock est insuffisant), crée la commande et publie **`order.created`**.  
2. `payment-service` consomme `order.created`, enregistre un paiement (RxDB) et publie **`payment.completed`**.  
3. `order-service` consomme `payment.completed` et passe la commande au statut **`paid`**.  
4. `notification-service` consomme notamment `order.created`, `payment.completed`, `stock.low`, `account.created` et journalise les notifications (RxDB + logs console).

## Documentation détaillée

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

## Comptes de démonstration

`npm run seed` crée tous les comptes ci-dessous d’un coup. Sinon, vous pouvez créer un administrateur via l’écran Inscription en choisissant le rôle « Administrateur », ou via REST :

`POST http://localhost:8080/auth/register` avec `{"username":"admin","email":"admin@local.test","password":"admin123","role":"admin"}`.

## Livrables pédagogiques

- Code multi-dossiers conforme à la structure demandée  
- Contrats gRPC (`proto/`)  
- README d’installation  
- Documentation REST / GraphQL / Kafka dans `docs/`  
- Schéma d’architecture (Mermaid ci-dessus)

## Limitations assumées (MVP)

- Paiement simulé (toujours « completed »).  
- Emails de notification simulés (journalisation + stockage RxDB).  
- Les rôles d’inscription « admin » sont acceptés à des fins de démo uniquement.
