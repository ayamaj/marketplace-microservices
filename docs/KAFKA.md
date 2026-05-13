# Documentation Kafka

Broker par défaut : `localhost:9092` (variable `KAFKA_BROKERS`, liste séparée par des virgules).

## Topics principaux

| Topic | Producteur | Consommateur(s) | Payload (exemple) |
|-------|------------|-----------------|-------------------|
| `order.created` | `order-service` | `payment-service`, `notification-service` | `{ "event":"order.created", "orderId", "userId", "total", "items" }` |
| `payment.completed` | `payment-service` | `notification-service` | `{ "event":"payment.completed", "paymentId", "orderId", "amount", "status" }` |
| `product.updated` | `product-service` | (extensible) | `{ "event":"product.updated", "productId", "action?" }` |
| `stock.updated` | `product-service` | `order-service` (journalisation / corrélation) | `{ "event":"stock.updated", "productId", "stock", "sellerId" }` |
| `stock.low` | `product-service` | `notification-service` | `{ "event":"stock.low", "productId", "stock", "title", "sellerId" }` |
| `notification.sent` | `payment-service`, `notification-service` | observabilité | `{ "event":"notification.sent", ... }` |
| `account.created` | `auth-service` | `notification-service` | `{ "event":"account.created", "userId", "email", "role" }` |

Les topics sont en général **auto-créés** lors du premier envoi si `KAFKA_AUTO_CREATE_TOPICS_ENABLE=true` (configuration Docker fournie).

## Tests rapides

- Vérifier les logs de `payment-service` après création d’une commande (consommation `order.created`).  
- Vérifier les logs de `notification-service` (réception des événements + lignes `[NOTIF:...]`).

## Docker

```bash
docker compose up -d
```

Attendre quelques secondes que Kafka soit prêt avant de lancer les services Node.
