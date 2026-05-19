# Architecture

## Diagramme global

```mermaid
flowchart TB
  subgraph FE[Client]
    UI[Frontend React<br/>Vite :5173]
  end

  subgraph GW[API Gateway :8080]
    REST[REST handlers]
    GQL[Apollo GraphQL]
    GRPC[gRPC clients]
  end

  subgraph SRV[Microservices Node.js]
    A[Auth<br/>REST :3001 · gRPC :50051 · SQLite]
    P[Product<br/>REST :3002 · gRPC :50052 · SQLite]
    O[Order + Cart<br/>REST :3003 · gRPC :50053 · SQLite]
    Pay[Payment<br/>REST :3004 · gRPC :50054 · RxDB]
    N[Notification<br/>REST :3005 · gRPC :50055 · RxDB]
  end

  subgraph MQ[Kafka Docker]
    K[(Broker :9092)]
  end

  UI -->|/api + /graphql| GW
  GRPC --> A
  GRPC --> P
  GRPC --> O
  GRPC --> Pay
  GRPC --> N
  REST -.->|profil / catégories / facture| A
  REST -.->|catégories / uploads| P
  REST -.->|facture PDF texte| Pay

  O -->|gRPC UpdateStock| P
  O -->|order.created| K
  Pay -->|payment.completed| K
  P -->|stock.low / stock.updated| K
  A -->|account.created| K
  K --> Pay
  K --> O
  K --> N
```

## Communication API Gateway

| Domaine | Protocole Gateway → MS | Remarque |
|---------|------------------------|----------|
| Auth register/login | **gRPC** | `AuthService` |
| Auth profil / users | HTTP legacy | Pas encore dans `.proto` |
| Produits CRUD | **gRPC** | `ProductService` |
| Catégories / uploads | HTTP legacy | Multipart fichiers |
| Panier | **gRPC** | `CartService` |
| Commandes | **gRPC** | `OrderService` |
| Paiements | **gRPC** | `PaymentService` |
| Facture | HTTP legacy | Génération texte côté payment-service |
| Notifications | **gRPC** | `NotificationService` |
| GraphQL | **gRPC** | Resolvers Apollo |

## Flux principal — Achat

```mermaid
sequenceDiagram
  participant U as Client (UI)
  participant G as Gateway (gRPC)
  participant O as Order
  participant P as Product (gRPC)
  participant K as Kafka
  participant Pay as Payment
  participant N as Notification

  U->>G: POST /orders (JWT)
  G->>O: gRPC CreateOrder
  O->>P: gRPC UpdateStock (-qty)
  O->>K: order.created
  K->>Pay: consume
  Pay->>K: payment.completed
  K->>O: consume → status paid
  K->>N: notifications
```

## Ports

| Composant | REST | gRPC |
|-----------|------|------|
| API Gateway | 8080 | — (client) |
| Auth | 3001 | 50051 |
| Product | 3002 | 50052 |
| Order + Cart | 3003 | 50053 |
| Payment | 3004 | 50054 |
| Notification | 3005 | 50055 |
| Kafka | — | 9092 |
| Frontend | 5173 | — |
