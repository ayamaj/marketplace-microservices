# Bases de données par microservice

Chaque microservice possède **sa propre base**, sans accès direct aux données des autres services (principe « database per service »).

| Microservice | Technologie | Emplacement / mode | Données stockées |
|--------------|-------------|-------------------|------------------|
| **auth-service** | SQLite3 | `auth-service/data/auth.db` | Utilisateurs, rôles, hash mot de passe |
| **product-service** | SQLite3 | `product-service/data/products.db` | Produits, catégories, métadonnées images |
| **order-service** | SQLite3 | `order-service/data/orders.db` | Paniers, commandes, statuts |
| **payment-service** | RxDB (mémoire) | Instance en RAM au runtime | Paiements, historique |
| **notification-service** | RxDB (mémoire) | Instance en RAM au runtime | Journal des notifications |

## Justification

- **SQLite3** : persistance fichier, requêtes SQL, adapté aux catalogues et commandes durables.
- **RxDB** : conforme au cahier des charges pour Paiement et Notifications ; stockage réactif en mémoire pour un MVP pédagogique (données perdues au redémarrage).

## Accès

Seul le microservice propriétaire lit/écrit sa base. Les autres services passent par **REST**, **gRPC** ou **Kafka**.
