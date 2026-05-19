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

**Sans Docker** (Kafka **4.0.2**, KRaft) :

```bash
cd marketplace-microservices
npm run kafka:up      # télécharge + démarre localhost:9092
npm run dev:kafka     # microservices avec événements Kafka
```

**Avec Docker** : `npm run kafka:docker:up` puis `npm run dev:kafka` (image `apache/kafka:4.0.2`).

Réinstallation propre (ex. mise à jour 3.x → 4.x) : `npm run kafka:reset` puis `npm run kafka:up`.

> **Windows** : si le chemin du projet contient des **espaces** (ex. `C:\Users\Aya majdoub\...`),
> les scripts natifs gèrent les guillemets automatiquement. En cas d’échec persistant, déplacez
> le projet vers un dossier sans espace ou utilisez Docker.

Lancez un broker avec **auto-création des topics** activée. Le projet **tolère l’absence du broker** :
mode dégradé REST + gRPC (`KAFKA_ENABLED=false` dans `npm run dev`).
