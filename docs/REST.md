# Documentation REST

Tous les chemins ci-dessous sont exposés publiquement sur les microservices. En développement, le **frontend** et les clients passent par la passerelle `http://localhost:8080` (préfixe identique : `/auth`, `/products`, etc.).

## Auth (`auth-service`, port 3001)

| Méthode | Chemin | Description |
|---------|--------|-------------|
| POST | `/auth/register` | Inscription (`username`, `email`, `password`, `role`: `client` \| `seller` \| `admin`) |
| POST | `/auth/login` | Connexion → JWT |
| GET | `/auth/users` | Liste utilisateurs (**admin**, Bearer JWT) |
| GET | `/auth/profile` | Profil (**Bearer**) |
| PUT | `/auth/profile` | Mise à jour profil (**Bearer**) |
| DELETE | `/auth/user/:id` | Suppression utilisateur (**admin**, **Bearer**) |

## Produits (`product-service`, port 3002)

| Méthode | Chemin | Description |
|---------|--------|-------------|
| GET | `/categories` | Liste catégories |
| POST | `/categories` | Création catégorie |
| PUT | `/categories/:id` | Mise à jour |
| DELETE | `/categories/:id` | Suppression |
| GET | `/products` | Catalogue (`?category=&sellerId=`) |
| GET | `/products/search?q=` | Recherche texte |
| GET | `/products/:id` | Détail |
| POST | `/products` | Création JSON ou `multipart/form-data` (`image` fichier optionnel) |
| PUT | `/products/:id` | Mise à jour |
| DELETE | `/products/:id` | Suppression |
| PATCH | `/products/:id/stock` | `{"delta": n}` — publie `stock.updated` / `stock.low` |

Fichiers statiques : `/uploads/...`

## Commandes (`order-service`, port 3003)

| Méthode | Chemin | Description |
|---------|--------|-------------|
| GET | `/cart/:userId` | Contenu panier |
| POST | `/cart/:userId/items` | `productId`, `quantity`, `unitPrice` |
| PUT | `/cart/:userId/items/:productId` | Modifier quantité |
| DELETE | `/cart/:userId/items/:productId` | Retirer ligne |
| DELETE | `/cart/:userId` | Vider le panier |
| POST | `/orders` | `userId`, `fromCart` (défaut `true`) — publie `order.created` |
| GET | `/orders` | `?userId=` ou toutes |
| GET | `/orders/:id` | Détail |
| PUT | `/orders/:id` | `status` |
| DELETE | `/orders/:id` | Suppression |

## Paiements (`payment-service`, port 3004)

| Méthode | Chemin | Description |
|---------|--------|-------------|
| POST | `/payments` | `orderId`, `amount`, `paymentMethod` |
| GET | `/payments/:id` | Détail |
| GET | `/payments/history` | Historique |
| GET | `/payments/:id/invoice` | Facture texte (téléchargeable) |

Le service consomme aussi `order.created` (Kafka) pour créer un paiement automatique.

## Notifications (`notification-service`, port 3005)

| Méthode | Chemin | Description |
|---------|--------|-------------|
| GET | `/notifications[?recipient=&limit=]` | Liste des notifications |
| POST | `/notifications` | Créer une notification (`type`, `recipient`, `payload`) |

Le service consomme aussi `order.created`, `payment.completed`, `stock.low`, `account.created` sur Kafka pour générer automatiquement les notifications.

## API Gateway (port 8080)

- Proxy transparent vers les chemins ci-dessus.  
- `GET /health`  
- `DELETE /admin/auth/user/:id` : suppression utilisateur avec validation JWT + rôle admin côté passerelle.  
- GraphQL : voir [GRAPHQL.md](GRAPHQL.md).
