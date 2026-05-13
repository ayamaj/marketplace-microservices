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

Les topics sont en général **auto-créés** lors du premier envoi si `KAFKA_AUTO_CREATE_TOPICS_ENABLE=true` sur le broker.

## Tests rapides

- Vérifier les logs de `payment-service` après création d’une commande (consommation `order.created`).  
- Vérifier les logs de `notification-service` (réception des événements + lignes `[NOTIF:...]`).

## Démarrage

Lancez n'importe quel broker Kafka écoutant sur `localhost:9092` avec **auto-création des
topics activée**. Les services Node se connecteront automatiquement au démarrage.

Le projet **tolère l'absence du broker** : si Kafka n'est pas joignable, les services
fonctionnent en mode dégradé (les chemins REST + gRPC restent opérationnels).
