# Rapport de projet — Marketplace E-commerce

**Module :** Services orientés architecture (SoA) & Microservices  
**Encadrant :** Dr. Salah Gontara  
**Année universitaire :** 2025–2026  
**Type de projet :** Marketplace e-commerce avancée  
**Dépôt :** `marketplace-microservices/`

---

## Table des matières

1. [Introduction](#1-introduction)
2. [Contexte et objectifs](#2-contexte-et-objectifs)
3. [Architecture du système](#3-architecture-du-système)
4. [Microservices](#4-microservices)
5. [Bases de données](#5-bases-de-données)
6. [API Gateway](#6-api-gateway)
7. [Communication gRPC](#7-communication-grpc)
8. [API REST](#8-api-rest)
9. [API GraphQL](#9-api-graphql)
10. [Apache Kafka](#10-apache-kafka)
11. [Sécurité](#11-sécurité)
12. [Frontend](#12-frontend)
13. [Tests et validation](#13-tests-et-validation)
14. [Installation et déploiement](#14-installation-et-déploiement)
15. [Conformité au cahier des charges](#15-conformité-au-cahier-des-charges)
16. [Limitations](#16-limitations)
17. [Conclusion](#17-conclusion)
18. [Annexes](#18-annexes)

---

## 1. Introduction

Ce document présente le projet **Marketplace E-commerce**, une plateforme de vente en ligne développée selon une **architecture microservices** en **Node.js**. L’application permet à des **clients** d’acheter des produits, à des **vendeurs** de gérer leur catalogue, et à des **administrateurs** de superviser la plateforme.

Le projet répond au cahier des charges du mini-projet SoA & Microservices en démontrant l’usage combiné de :

- **REST** (API synchrone classique)
- **GraphQL** (requêtes flexibles)
- **gRPC** (communication inter-services performante)
- **Kafka** (événements métier asynchrones)
- **SQLite3** et **RxDB** (persistance par service)
- **JWT** (authentification et autorisation)

---

## 2. Contexte et objectifs

### 2.1 Contexte

Les plateformes e-commerce modernes s’appuient sur des architectures distribuées pour assurer scalabilité, résilience et évolutivité. Ce projet reproduit ce modèle à l’échelle pédagogique avec cinq microservices métier, une passerelle API et une interface React.

### 2.2 Objectifs fonctionnels

| Domaine | Fonctionnalités |
|---------|-----------------|
| Utilisateurs | Inscription, connexion, profil, rôles (client / vendeur / admin) |
| Produits | CRUD, catégories, recherche, stock, upload d’images |
| Commandes | Panier, validation, historique, statuts |
| Paiement | Traitement simulé, historique, facture texte |
| Notifications | Commande, paiement, stock faible, compte créé |

### 2.3 Objectifs techniques

- Séparation stricte des responsabilités (un service = une base = un dépôt npm)
- Contrats **Protobuf** (`proto/`) pour gRPC
- Découplage temporel via **Kafka**
- Point d’entrée unique : **API Gateway** (REST + GraphQL)
- Documentation et jeux de tests reproductibles

---

## 3. Architecture du système

### 3.1 Diagramme global

```mermaid
flowchart TB
  subgraph Client
    FE[Frontend React<br/>:5173]
  end

  subgraph Gateway
    GW[API Gateway<br/>:8080<br/>REST + GraphQL]
  end

  subgraph Microservices
    A[auth-service<br/>:3001 / gRPC :50051<br/>SQLite]
    P[product-service<br/>:3002 / gRPC :50052<br/>SQLite]
    O[order-service<br/>:3003 / gRPC :50053<br/>SQLite]
    Pay[payment-service<br/>:3004 / gRPC :50054<br/>RxDB]
    N[notification-service<br/>:3005 / gRPC :50055<br/>RxDB]
  end

  subgraph Messaging
    K[(Kafka :9092)]
  end

  FE -->|/api| GW
  GW -->|gRPC| A
  GW -->|gRPC| P
  GW -->|gRPC| O
  GW -->|gRPC| Pay
  GW -->|gRPC| N
  GW -.->|HTTP| A
  GW -.->|HTTP| P

  O -->|gRPC UpdateStock| P
  O -->|order.created| K
  Pay -->|payment.completed| K
  P -->|stock.low| K
  A -->|account.created| K
  K --> Pay
  K --> O
  K --> N
```

### 3.2 Structure du dépôt

```
marketplace-microservices/
├── api-gateway/           # Passerelle REST + GraphQL
├── auth-service/
├── product-service/
├── order-service/
├── payment-service/
├── notification-service/
├── frontend/              # React + Vite
├── proto/                 # Contrats gRPC
├── shared/                # kafka.mjs, notify.mjs, user-email.mjs
├── docs/                  # Documentation
├── scripts/               # seed, smoke-test, Kafka natif
└── tests/                 # Postman, marketplace.http
```

### 3.3 Table des ports

| Composant | REST | gRPC |
|-----------|------|------|
| Frontend | 5173 | — |
| API Gateway | 8080 | — |
| auth-service | 3001 | 50051 |
| product-service | 3002 | 50052 |
| order-service | 3003 | 50053 |
| payment-service | 3004 | 50054 |
| notification-service | 3005 | 50055 |
| Kafka | — | 9092 |

---

## 4. Microservices

### 4.1 auth-service

- **Rôle :** gestion des comptes, hash bcrypt, émission et validation JWT
- **REST :** `/auth/register`, `/auth/login`, `/auth/profile`, `/auth/users`
- **gRPC :** `AuthService` — Register, Login, ValidateToken
- **Événement :** `account.created`

### 4.2 product-service

- **Rôle :** catalogue, catégories, gestion du stock, fichiers images (`/uploads`)
- **gRPC :** `ProductService` — CreateProduct, GetProduct, UpdateProduct, DeleteProduct, UpdateStock, ListProducts
- **Événements :** `product.updated`, `stock.updated`, `stock.low`

### 4.3 order-service

- **Rôle :** panier persistant par utilisateur, création de commandes
- **gRPC :** `OrderService` + `CartService`
- **Inter-service :** décrément de stock via gRPC vers product-service (rollback si stock insuffisant)
- **Événement :** `order.created` ; consomme `payment.completed`

### 4.4 payment-service

- **Rôle :** paiement simulé (statut `completed`), historique, facture texte
- **gRPC :** `PaymentService`
- **Consomme :** `order.created` ; **publie :** `payment.completed`

### 4.5 notification-service

- **Rôle :** journalisation des notifications métier
- **gRPC :** `NotificationService` — SendNotification, ListNotifications
- **Consomme :** `order.created`, `payment.completed`, `stock.low`, `account.created`

---

## 5. Bases de données

Principe **database per service** : aucun microservice n’accède directement à la base d’un autre.

| Service | Technologie | Emplacement |
|---------|-------------|-------------|
| auth-service | **SQLite3** | `auth-service/data/auth.db` |
| product-service | **SQLite3** | `product-service/data/products.db` |
| order-service | **SQLite3** | `order-service/data/orders.db` |
| payment-service | **RxDB** (mémoire) | Instance `payment_rxdb` en RAM |
| notification-service | **RxDB** (mémoire) | Instance `notification_rxdb` en RAM |

Les fichiers `.db` sont créés au premier lancement des services et ignorés par Git (`**/data/`, `*.db`).

**Tables principales (SQLite) :**

- **auth :** `users` (id, username, email, password_hash, role, …)
- **product :** `products`, `categories`
- **order :** `carts`, `orders`

---

## 6. API Gateway

### 6.1 Rôle

- Point d’entrée unique pour le frontend (`/api` → proxy Vite vers `:8080`)
- Validation JWT via gRPC `Auth.ValidateToken`
- Orchestration des appels gRPC vers les microservices
- Exposition GraphQL (Apollo Server 4) sur `/graphql`

### 6.2 Routage

| Domaine | Protocole gateway → MS |
|---------|------------------------|
| Auth register/login | gRPC |
| Auth profil / users | HTTP proxy |
| Produits (lecture, CRUD partiel) | gRPC |
| Catégories | HTTP forward REST |
| Uploads images | HTTP proxy |
| Panier | gRPC (CartService) |
| Commandes | gRPC (OrderService) |
| Paiements | gRPC |
| Notifications | gRPC + REST |
| GraphQL | gRPC (resolvers) |

---

## 7. Communication gRPC

### 7.1 Fichiers Protobuf

| Fichier | Package | Services |
|---------|---------|----------|
| `proto/auth.proto` | auth | AuthService |
| `proto/product.proto` | product | ProductService |
| `proto/order.proto` | order | OrderService, CartService |
| `proto/payment.proto` | payment | PaymentService |
| `proto/notification.proto` | notification | NotificationService |

### 7.2 Exemples de tests (Postman gRPC ou grpcurl)

| Méthode | Serveur | Message exemple |
|---------|---------|-----------------|
| `AuthService/Login` | `localhost:50051` | `{ "email": "client@local.test", "password": "client123" }` |
| `ProductService/ListProducts` | `localhost:50052` | `{ "search": "", "category": "", "seller_id": "" }` |
| `OrderService/CreateOrder` | `localhost:50053` | `{ "user_id": "...", "user_email": "...", "items": [...] }` |
| `PaymentService/ProcessPayment` | `localhost:50054` | `{ "order_id": "...", "amount": 100, "user_email": "..." }` |

---

## 8. API REST

Tous les endpoints publics passent par `http://localhost:8080` (voir `docs/REST.md`).

**Exemples clés :**

| Méthode | Endpoint | Description |
|---------|----------|-------------|
| POST | `/auth/register` | Inscription |
| POST | `/auth/login` | Connexion → JWT |
| GET | `/products` | Catalogue |
| POST | `/cart/:userId/items` | Ajout panier |
| POST | `/orders` | Créer commande (Bearer) |
| GET | `/payments/history` | Historique paiements |
| GET | `/notifications` | Mes notifications (Bearer) |

---

## 9. API GraphQL

**Endpoint :** `POST http://localhost:8080/graphql`

**Queries :** `products`, `product(id)`, `myOrders`, `order(id)`  
**Mutations :** `register`, `login`, `createProduct`

Exemple (mode GraphQL Postman) :

```graphql
query {
  products {
    id
    title
    price
    stock
  }
}
```

```graphql
mutation Login($email: String!, $password: String!) {
  login(email: $email, password: $password) {
    token
    role
    userId
  }
}
```

---

## 10. Apache Kafka

### 10.1 Topics

| Topic | Producteur | Consommateur(s) |
|-------|------------|-----------------|
| `order.created` | order-service | payment, notification |
| `payment.completed` | payment-service | order, notification |
| `stock.low` | product-service | notification |
| `stock.updated` | product-service | order (logs) |
| `account.created` | auth-service | notification |
| `product.updated` | product-service | — |

### 10.2 Flux d’achat

```mermaid
sequenceDiagram
  participant C as Client
  participant G as Gateway
  participant O as Order
  participant P as Product
  participant K as Kafka
  participant Pay as Payment
  participant N as Notification

  C->>G: POST /orders
  G->>O: gRPC CreateOrder
  O->>P: gRPC UpdateStock
  O->>K: order.created
  K->>Pay: paiement auto
  Pay->>K: payment.completed
  K->>O: status = paid
  K->>N: notifications
```

### 10.3 Démarrage Kafka

```bash
npm run kafka:up
npm run kafka:wait
npm run dev:kafka
```

Sans Kafka (`npm run dev`), le flux reste opérationnel via REST de secours.

---

## 11. Sécurité

- Mots de passe hashés avec **bcrypt**
- **JWT** HS256 (secret `JWT_SECRET`, expiration 7 jours)
- Validation du token côté gateway (gRPC ValidateToken + fallback local)
- Contrôle des rôles : `client`, `seller`, `admin`
- Routes protégées par middleware `Authorization: Bearer <token>`

---

## 12. Frontend

**Technologies :** React 18, React Router, Vite

| Route | Page | Rôles |
|-------|------|-------|
| `/` | Accueil | Tous |
| `/catalog` | Catalogue | Tous |
| `/cart` | Panier | Client |
| `/orders` | Commandes | Client |
| `/payments` | Paiements | Client |
| `/notifications` | Notifications | Connecté |
| `/seller` | Espace vendeur | Vendeur |
| `/admin` | Administration | Admin |

Navigation adaptée au rôle (pas de panier pour vendeur/admin).

---

## 13. Tests et validation

| Type | Outil | Emplacement |
|------|-------|-------------|
| REST / GraphQL | Postman | `tests/marketplace.postman_collection.json` |
| REST | REST Client | `tests/marketplace.http` |
| gRPC | Postman gRPC / grpcurl | `proto/*.proto` |
| Automatisé | smoke-test | `npm run test:smoke` |
| Données démo | seed | `npm run seed` |

**Comptes de démo :**

| Rôle | Email | Mot de passe |
|------|--------|--------------|
| Admin | admin@local.test | admin123 |
| Vendeur | seller@local.test | seller123 |
| Client | client@local.test | client123 |

---

## 14. Installation et déploiement

```bash
cd marketplace-microservices
npm install
npm run install:all
npm run kafka:up      # optionnel
npm run dev:kafka     # ou npm run dev
npm run seed          # dans un 2e terminal
```

**URLs :**

- Interface : http://localhost:5173
- API REST/GraphQL : http://localhost:8080
- GraphQL : http://localhost:8080/graphql

---

## 15. Conformité au cahier des charges

| Exigence | Statut |
|----------|--------|
| ≥ 3 microservices Node.js | ✅ (5) |
| API Gateway REST + GraphQL | ✅ |
| gRPC + fichiers .proto | ✅ |
| Kafka (événements métier) | ✅ |
| Bases indépendantes SQLite + RxDB | ✅ |
| Client / interface de test | ✅ (React) |
| Documentation livrable | ✅ |
| Collaboration GitHub | ⚠️ À prouver par l’équipe |

---

## 16. Limitations

- Paiement **simulé** (toujours réussi)
- RxDB **en mémoire** : paiements/notifications perdus au redémarrage
- Gateway **partiellement** en proxy HTTP (profil, uploads, facture)
- Kafka requis pour démo événementielle complète
- Pas de déploiement cloud/conteneurs complets dans le dépôt standard

---

## 17. Conclusion

Le projet **Marketplace E-commerce** implémente une architecture microservices complète et démontrable, conforme au cahier des charges SoA & Microservices. Il couvre les protocoles REST, GraphQL, gRPC et Kafka, avec des bases de données séparées et une interface utilisateur moderne pour trois profils (client, vendeur, administrateur).

Le système est prêt pour une soutenance technique incluant démonstration live, tests Postman (REST, GraphQL, gRPC) et présentation des schémas d’architecture.

---

## 18. Annexes

### A. Documentation associée

- `README.md` — installation
- `docs/ARCHITECTURE.md` — diagrammes
- `docs/REST.md` — endpoints REST
- `docs/GRAPHQL.md` — schéma GraphQL
- `docs/KAFKA.md` — topics Kafka
- `docs/DATABASES.md` — bases de données
- `docs/CAHIER_DES_CHARGES.md` — spécifications détaillées
- `CONTRIBUTING.md` — collaboration GitHub

### B. Barème indicatif (rappel)

| Critère | Points |
|---------|--------|
| gRPC | 5 |
| REST | 3 |
| GraphQL | 3 |
| Kafka | 3 |
| Fonctionnalités globales | 2 |
| Originalité / collaboration | 4 |
| **Total** | **20** |

---

*Document généré pour le projet marketplace-microservices — Année universitaire 2025–2026.*
