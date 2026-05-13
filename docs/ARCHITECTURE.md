# Architecture

## Diagramme global

```mermaid
flowchart TB
  subgraph FE[Client]
    UI[Frontend React<br/>Vite :5173]
  end

  subgraph GW[API Gateway :8080]
    REST[Proxy REST]
    GQL[Apollo GraphQL]
    JWT[JWT / gRPC ValidateToken]
  end

  subgraph SRV[Microservices Node.js]
    A[Auth Service<br/>REST :3001 · gRPC :50051<br/>SQLite]
    P[Product Service<br/>REST :3002 · gRPC :50052<br/>SQLite + uploads]
    O[Order Service<br/>REST :3003 · gRPC :50053<br/>SQLite]
    Pay[Payment Service<br/>REST :3004 · gRPC :50054<br/>RxDB]
    N[Notification Service<br/>gRPC :50055<br/>RxDB]
  end

  subgraph MQ[Bus événementiel optionnel]
    K[(Kafka :9092 *)]
  end

  UI -->|REST /api/* + /graphql| GW
  GW -->|HTTP proxy| A
  GW -->|HTTP proxy| P
  GW -->|HTTP proxy| O
  GW -->|HTTP proxy| Pay
  GW -.->|gRPC| A
  GW -.->|gRPC| P

  O -.->|gRPC UpdateStock| P
  O -->|publish order.created| K
  P -->|stock.updated / stock.low / product.updated| K
  A -->|account.created| K
  Pay -->|publish payment.completed| K

  K -->|order.created| Pay
  K -->|payment.completed| O
  K -->|order.created / payment.completed / stock.low / account.created| N
```

\* Kafka est optionnel : sans broker, REST/gRPC continuent de fonctionner et les
producteurs/consommateurs Kafka rejouent silencieusement.

## Flux principal — Achat

```mermaid
sequenceDiagram
  participant U as Client (UI)
  participant G as Gateway
  participant O as Order
  participant P as Product (gRPC)
  participant K as Kafka
  participant Pay as Payment
  participant N as Notification

  U->>G: POST /cart/{user}/items
  G->>O: HTTP proxy
  U->>G: POST /orders {fromCart:true}
  G->>O: HTTP proxy
  loop pour chaque article
    O->>P: gRPC UpdateStock(-qty)
    P-->>O: success/failure
  end
  O->>K: publish order.created
  K-->>Pay: order.created
  Pay->>Pay: enregistre paiement (RxDB)
  Pay->>K: publish payment.completed
  K-->>O: payment.completed
  O->>O: status = paid
  K-->>N: order.created / payment.completed
  N->>N: log + RxDB
  U->>G: GET /orders?userId=
  G->>O: HTTP proxy
  O-->>U: liste commandes (status: paid)
```

## Données — répartition par service

| Service | Stockage | Tables / collections |
|--------|----------|----------------------|
| Auth | SQLite | `users` |
| Product | SQLite | `categories`, `products` (+ uploads/) |
| Order | SQLite | `carts`, `orders` |
| Payment | RxDB (mémoire) | `payments` |
| Notification | RxDB (mémoire) | `notifications` |

## Topics Kafka (résumé)

| Topic | Producteurs | Consommateurs |
|-------|-------------|---------------|
| `order.created` | Order | Payment, Notification |
| `payment.completed` | Payment | Order, Notification |
| `product.updated` | Product | observabilité |
| `stock.updated` | Product | Order |
| `stock.low` | Product | Notification |
| `account.created` | Auth | Notification |
| `notification.sent` | Payment, Notification | observabilité |
