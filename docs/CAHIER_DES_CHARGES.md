# Cahier des charges — Marketplace E-commerce Microservices

## 1. Informations générales

| Champ | Valeur |
|-------|--------|
| Titre | Marketplace E-commerce avancée — Architecture microservices |
| Module | SoA & Microservices (mini-projet) |
| Encadrant | Dr. Salah Gontara |
| Année universitaire | 2025 – 2026 |
| Technologies imposées | Node.js, REST, GraphQL, gRPC, Kafka, SQLite3, RxDB, JWT |
| Dépôt | `marketplace-microservices/` |

## 2. Contexte

Le commerce électronique est un domaine majeur des systèmes d'information modernes. Les plateformes
e-commerce industrielles s'appuient sur des architectures **microservices** pour gagner en
**scalabilité**, **disponibilité** et **maintenabilité**.

Ce projet construit une marketplace pédagogique reproduisant ce modèle :

- Les **clients** parcourent un catalogue, ajoutent au panier, passent commande et paient.
- Les **vendeurs** publient et gèrent leurs produits, surveillent leurs commandes reçues.
- Les **administrateurs** supervisent utilisateurs, produits, commandes et chiffre d'affaires.

Le système est distribué : chaque domaine fonctionnel est un microservice indépendant, avec sa
**propre base** et son **propre cycle de vie**. La communication est mixte : **REST** (synchrone
externe), **gRPC** (synchrone inter-services pour les opérations à fort couplage), **Kafka** (asynchrone
événementiel pour le découplage temporel).

## 3. Objectifs

### 3.1 Général

Concevoir, développer, documenter et démontrer une plateforme e-commerce complète composée de
microservices Node.js indépendants, communiquant via gRPC et Kafka, exposée par une passerelle
API unifiant REST et GraphQL, avec un frontend React.

### 3.2 Techniques

- Architecture **microservices** strictement séparée (un service = un dossier, un `package.json`, une base).
- Maîtrise de **gRPC** et de **Protobuf** (`proto/`).
- Maîtrise de **Kafka** pour la communication événementielle (topics, producteurs, consommateurs).
- Exposition d'**APIs REST** propres et d'un endpoint **GraphQL** unifié.
- Gestion de **bases indépendantes** : SQLite (Auth/Product/Order) et RxDB (Payment/Notification).
- Sécurisation des échanges par **JWT** (signature, validation, rôles).
- Organisation d'un projet distribué (Docker, scripts, documentation, tests).

## 4. Étude des besoins

### 4.1 Besoins fonctionnels

| Domaine | Fonctionnalités attendues |
|---------|---------------------------|
| Utilisateurs | inscription, connexion, déconnexion, gestion des rôles, modification du profil |
| Produits | ajout, modification, suppression, consultation catalogue, gestion catégories, gestion stock, upload image |
| Commandes | panier (ajout/suppression/modif. quantité), validation, création commande, historique, suivi statut |
| Paiement | validation, confirmation, historique, **génération de facture** |
| Notifications | confirmation commande, notification paiement, alerte stock faible, notification compte créé |
| Administration | gestion utilisateurs, gestion vendeurs, gestion produits, statistiques, suppression de contenus |

### 4.2 Besoins non fonctionnels

- **Sécurité** : mots de passe hashés (bcrypt), JWT signé, validation côté passerelle, contrôle des rôles.
- **Modularité** : chaque microservice est autonome et déployable séparément.
- **Scalabilité** : services sans état applicatif partagé, communication événementielle via Kafka.
- **Maintenabilité** : code en ESM, séparation REST / gRPC / Kafka, scripts d'install et de dev unifiés.
- **Performance** : SQLite local + RxDB mémoire pour latence faible ; gRPC pour les chemins critiques.
- **Distribution** : `docker-compose` complet (profil `full`) pour exécuter toute la pile.
- **Tolérance aux erreurs** : tous les producteurs/consommateurs Kafka gèrent l'indisponibilité du broker.

## 5. Acteurs

| Acteur | Rôle |
|--------|------|
| Client | Achète des produits, gère son panier, suit ses commandes et paiements |
| Vendeur | Publie et gère ses produits, consulte les commandes reçues |
| Administrateur | Supervise la plateforme : utilisateurs, produits, statistiques |
| API Gateway | Point d'entrée unique (REST + GraphQL), valide les JWT |
| Kafka Broker | Bus événementiel asynchrone |

## 6. Architecture générale

### 6.1 Composants

- `api-gateway/` — Passerelle Express + Apollo GraphQL.
- `auth-service/` — Authentification, profils, rôles.
- `product-service/` — Catalogue, catégories, stock, images.
- `order-service/` — Panier et commandes.
- `payment-service/` — Paiements et factures.
- `notification-service/` — Notifications événementielles.
- `frontend/` — Application React + Vite.
- `proto/` — Contrats gRPC partagés.
- `docs/`, `tests/`, `scripts/` — Documentation, tests, outillage.

### 6.2 Schéma (Mermaid)

```mermaid
flowchart TB
  UI[Frontend React :5173] --> GW[API Gateway :8080<br/>REST + GraphQL]
  GW -->|HTTP| A[Auth :3001]
  GW -->|HTTP| P[Product :3002]
  GW -->|HTTP| O[Order :3003]
  GW -->|HTTP| Pay[Payment :3004]
  GW -.->|gRPC| A
  GW -.->|gRPC| P
  O -.->|gRPC UpdateStock| P
  O -->|order.created| K[(Kafka)]
  P -->|stock.updated / stock.low / product.updated| K
  A -->|account.created| K
  Pay -->|payment.completed| K
  K -->|order.created| Pay
  K -->|payment.completed| O
  K -->|tous événements| N[Notification :50055]
```

Diagrammes complets : [`docs/ARCHITECTURE.md`](ARCHITECTURE.md).

## 7. Description détaillée des microservices

### 7.1 Authentification

**Rôle :** gestion des comptes, hash bcrypt, génération et validation des **JWT** (HS256, 7 jours).

| Donnée | Type |
|--------|------|
| `id` | UUID v4 |
| `username` | string unique |
| `email` | string unique |
| `password_hash` | string (bcrypt) |
| `role` | `client` / `seller` / `admin` |

**REST** (port 3001)

```
POST   /auth/register
POST   /auth/login
GET    /auth/profile
PUT    /auth/profile
GET    /auth/users          # admin
DELETE /auth/user/:id       # admin
```

**gRPC** (port 50051) — `auth.AuthService`

```protobuf
rpc Register(RegisterRequest)        returns (RegisterResponse);
rpc Login(LoginRequest)              returns (LoginResponse);
rpc ValidateToken(TokenRequest)      returns (TokenResponse);
```

**Persistance :** SQLite (`auth-service/data/auth.db`).

**Événement émis :** `account.created`.

### 7.2 Produits

**Rôle :** catalogue, catégories, gestion stock, upload d'images.

| Donnée | Type |
|--------|------|
| `id`, `title`, `description`, `price`, `stock`, `category`, `sellerId`, `image` | UUID / string / number / path |

**REST** (port 3002)

```
GET    /products
GET    /products/search?q=
GET    /products/:id
POST   /products            # JSON ou multipart (image)
PUT    /products/:id
DELETE /products/:id
PATCH  /products/:id/stock  # delta
GET    /categories
POST   /categories
PUT    /categories/:id
DELETE /categories/:id
GET    /uploads/*
```

**gRPC** (port 50052) — `product.ProductService` : `CreateProduct`, `GetProduct`,
`UpdateProduct`, `DeleteProduct`, `UpdateStock`, `ListProducts`.

**Persistance :** SQLite (`product-service/data/products.db`).

**Événements émis :** `product.updated`, `stock.updated`, `stock.low`.

### 7.3 Commandes

**Rôle :** panier persistant par utilisateur et création de commandes avec décrément
**transactionnel** du stock via gRPC `ProductService.UpdateStock` (rollback si une ligne échoue).

**REST** (port 3003)

```
GET    /cart/:userId
POST   /cart/:userId/items
PUT    /cart/:userId/items/:productId
DELETE /cart/:userId/items/:productId
DELETE /cart/:userId
POST   /orders
GET    /orders[?userId=]
GET    /orders/:id
PUT    /orders/:id
DELETE /orders/:id
```

**gRPC** (port 50053) — `order.OrderService` : `CreateOrder`, `GetOrder`, `UpdateOrder`, `ListOrders`.

**Persistance :** SQLite (`order-service/data/orders.db`).

**Événements émis :** `order.created`.  
**Événements consommés :** `payment.completed` → `status = paid`, `stock.updated` (journalisation).

### 7.4 Paiement

**Rôle :** traitement (simulé), validation, historique, **génération de facture texte**.

| Donnée | Type |
|--------|------|
| `id`, `order_id`, `amount`, `status`, `payment_method`, `created_at` | UUID / number / string |

**REST** (port 3004)

```
POST /payments
GET  /payments/history
GET  /payments/:id
GET  /payments/:id/invoice    # facture texte
```

**gRPC** (port 50054) — `payment.PaymentService` : `ProcessPayment`, `VerifyPayment`,
`GetPayment`, `ListHistory`.

**Persistance :** **RxDB** (storage mémoire).

**Événements consommés :** `order.created` → paiement automatique.  
**Événements émis :** `payment.completed`, `notification.sent`.

### 7.5 Notifications

**Rôle :** réception et journalisation des événements (logs + RxDB).

**gRPC** (port 50055) — `notification.NotificationService` : `SendNotification`, `ListNotifications`.

**Persistance :** **RxDB** (storage mémoire).

**Topics consommés :** `order.created`, `payment.completed`, `stock.low`, `account.created`.

## 8. API Gateway

**Rôle :** point d'entrée unique pour le frontend et les outils externes.

- Proxy REST (http-proxy-middleware v3 avec `pathFilter`) vers tous les microservices.
- Endpoint **GraphQL** (`/graphql`) implémenté avec **Apollo Server 4**.
- Validation **JWT** :
  - middleware Express pour les routes admin protégées (`/admin/...`) ;
  - contexte GraphQL : appel **gRPC** `Auth.ValidateToken` pour résoudre `ctx.user`.

| Type | Endpoint |
|------|----------|
| Health | `GET /health` |
| Admin | `DELETE /admin/auth/user/:id` |
| Proxy | `/auth/*`, `/products/*`, `/categories/*`, `/uploads/*`, `/cart/*`, `/orders/*`, `/payments/*` |
| GraphQL | `POST /graphql` |

## 9. GraphQL

```graphql
type Query {
  products(search: String, category: String): [Product!]!
  product(id: ID!): Product
  myOrders: [Order!]!
  order(id: ID!): Order
}

type Mutation {
  register(username: String!, email: String!, password: String!, role: String): User
  login(email: String!, password: String!): AuthPayload
  createProduct(
    title: String!, description: String, price: Float!, stock: Int,
    category: String!, sellerId: String, image: String
  ): Product
}
```

`createProduct` est réservé aux rôles `seller` ou `admin`. `myOrders` exige un Bearer JWT.

## 10. Kafka

Broker par défaut `localhost:9092` (variable `KAFKA_BROKERS`).

| Topic | Producteur | Consommateurs | Charge utile résumée |
|-------|-----------|---------------|----------------------|
| `order.created` | Order | Payment, Notification | `orderId`, `userId`, `total`, `items` |
| `payment.completed` | Payment | Order, Notification | `paymentId`, `orderId`, `amount`, `status` |
| `product.updated` | Product | observabilité | `productId`, `action?` |
| `stock.updated` | Product | Order | `productId`, `stock`, `sellerId` |
| `stock.low` | Product | Notification | `productId`, `stock`, `title`, `sellerId` |
| `account.created` | Auth | Notification | `userId`, `email`, `role` |
| `notification.sent` | Payment, Notification | observabilité | `type`, `notificationId` |

**Flux nominal d'un achat** : voir [`docs/ARCHITECTURE.md`](ARCHITECTURE.md) (diagramme de séquence).

## 11. Bases de données

| Service | Stockage | Justification |
|---------|----------|---------------|
| Auth | SQLite (fichier) | Données utilisateurs durables, intégrité référentielle simple. |
| Product | SQLite (fichier) | Catalogue + catégories, requêtes filtrées et recherche. |
| Order | SQLite (fichier) | Commandes durables, panier persistant par utilisateur. |
| Payment | RxDB (mémoire) | Conforme au cahier des charges ; réactif et adapté à un usage léger. |
| Notification | RxDB (mémoire) | Journalisation rapide d'événements éphémères. |

Le **chaque-service-sa-base** est strictement respecté : aucun accès direct cross-service.

## 12. Sécurité

- **Hash** bcrypt (12 rounds) pour les mots de passe.
- **JWT** HS256, expiration 7 jours, secret partagé par `JWT_SECRET`.
- Vérification du token côté passerelle via **gRPC `ValidateToken`** (chaîne d'autorité unifiée).
- Contrôle des **rôles** (`client` / `seller` / `admin`) pour les opérations sensibles.
- Validation des entrées (champs obligatoires, types, présence).
- Le frontend stocke le JWT en `localStorage` et l'envoie via header `Authorization`.

## 13. Frontend

Technologie : **React 18** + **React Router** + **Vite**.

| Type d'utilisateur | Écrans |
|--------------------|--------|
| Client | Accueil, Catalogue (recherche + filtre catégorie), Fiche produit, Panier, Commandes, Paiements, Connexion, Inscription |
| Vendeur | Dashboard : création/édition/suppression produits, upload image, liste produits, commandes reçues |
| Administrateur | Stats globales (utilisateurs, produits, commandes, revenu), gestion utilisateurs, gestion produits, commandes récentes |

Le frontend appelle la passerelle via le proxy Vite (`/api` → `http://localhost:8080`).

## 14. Docker

`docker-compose.yml` à la racine :

- Services systématiquement présents : `zookeeper`, `kafka`.
- Sous **profil `full`** : `auth-service`, `product-service`, `order-service`, `payment-service`,
  `notification-service`, `api-gateway`, `frontend`.

Commandes :

```bash
docker compose up -d                     # Kafka seul (mode dev local)
docker compose --profile full up -d --build   # Pile complète conteneurisée
```

Chaque microservice dispose de son propre **Dockerfile** ; le frontend produit un build Vite servi
par **Nginx**.

## 15. Organisation du dépôt

```
marketplace-microservices/
├── api-gateway/
├── auth-service/
├── product-service/
├── order-service/
├── payment-service/
├── notification-service/
├── frontend/
├── proto/                          # .proto partagés
├── docs/                           # Documentation
│   ├── ARCHITECTURE.md
│   ├── CAHIER_DES_CHARGES.md
│   ├── GRAPHQL.md
│   ├── KAFKA.md
│   └── REST.md
├── scripts/
│   └── seed.mjs                    # Comptes + catégories + produits de démo
├── tests/
│   ├── marketplace.http            # REST Client / Thunder Client
│   └── marketplace.postman_collection.json
├── docker-compose.yml
├── package.json                    # scripts dev/install:all/seed/kafka
└── README.md
```

## 16. Tests

| Couche | Outils |
|--------|--------|
| REST | Postman (collection fournie), REST Client (`tests/marketplace.http`) |
| gRPC | BloomRPC ou grpcurl avec les fichiers `proto/` |
| Kafka | Observation des logs des consommateurs, ou outils Kafka (kafka-console-consumer) |
| Bout en bout | Frontend + script `npm run seed` qui crée les comptes et les produits |

## 17. Livrables

| Livrable | Emplacement |
|----------|-------------|
| Code source complet | dépôt `marketplace-microservices/` |
| README d'installation et d'exécution | [`README.md`](../README.md) |
| Fichiers Protobuf | [`proto/`](../proto) |
| Documentation REST | [`docs/REST.md`](REST.md) |
| Documentation GraphQL | [`docs/GRAPHQL.md`](GRAPHQL.md) |
| Documentation Kafka | [`docs/KAFKA.md`](KAFKA.md) |
| Schéma d'architecture | [`docs/ARCHITECTURE.md`](ARCHITECTURE.md) |
| Cahier des charges (ce document) | [`docs/CAHIER_DES_CHARGES.md`](CAHIER_DES_CHARGES.md) |
| Collection Postman | [`tests/marketplace.postman_collection.json`](../tests/marketplace.postman_collection.json) |
| Tests REST | [`tests/marketplace.http`](../tests/marketplace.http) |
| Données de démo | `npm run seed` (`scripts/seed.mjs`) |

## 18. Planning indicatif

| Semaine | Travail | Statut |
|---------|---------|--------|
| 1 | Analyse des besoins, choix techniques | OK |
| 2 | Architecture, contrats `.proto`, scaffolding | OK |
| 3 | API Gateway, JWT, GraphQL initial | OK |
| 4 | Auth Service (REST + gRPC + SQLite) | OK |
| 5 | Product Service (catalogue, stock, upload) | OK |
| 6 | Order Service (panier, gRPC stock, événements) | OK |
| 7 | Payment + Notification (RxDB + Kafka complet) | OK |
| 8 | Frontend (client + vendeur + admin) | OK |
| 9 | Tests Postman / REST / gRPC / Kafka | OK |
| 10 | Documentation finale, Docker, livrables | OK |

## 19. Démarrage rapide

```bash
# 1. Installation
npm install                      # à la racine (concurrently)
npm run install:all              # tous les sous-projets

# 2. (Optionnel) Kafka via Docker
docker compose up -d

# 3. Démarrage de toute la pile
npm run dev                      # auth + product + order + payment + notif + gateway + front

# 4. Jeu de données
npm run seed

# 5. Application
open http://localhost:5173
```

Comptes de démo créés par `npm run seed` :

| Compte | Email | Mot de passe |
|--------|-------|---------------|
| Admin | admin@local.test | admin123 |
| Vendeur | seller@local.test | seller123 |
| Client | client@local.test | client123 |

## 20. Conclusion

Le projet implémente une marketplace e-commerce conforme aux principes des architectures
microservices : **REST**, **GraphQL**, **gRPC**, **Kafka**, **bases indépendantes**,
**sécurité JWT**, **communication événementielle**, **frontend dédié** et **déploiement Docker**.
Il répond intégralement aux exigences fonctionnelles et techniques du mini-projet **SoA &
Microservices**.
