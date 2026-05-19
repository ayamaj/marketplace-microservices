# Guide de collaboration (GitHub)

Ce projet est réalisé en **binôme ou trinôme**. La collaboration doit être visible sur **GitHub**.

## Organisation recommandée

1. Créer une **organisation GitHub** ou un dépôt partagé avec tous les membres.
2. Utiliser des **branches** par fonctionnalité : `feature/auth-grpc`, `feature/kafka`, `fix/gateway`, etc.
3. Fusionner via **Pull Requests** avec relecture entre pairs.
4. Messages de commit **clairs** (ex. `feat(order): add CartService gRPC`).

## Répartition des tâches (exemple)

| Membre | Domaines suggérés |
|--------|-------------------|
| 1 | Auth, API Gateway, sécurité JWT |
| 2 | Product, Order, gRPC stock |
| 3 | Payment, Notification, Kafka, documentation |

## KPI évalués par l’enseignant

- Régularité des commits
- Participation équilibrée (pourcentage de contribution GitHub)
- Cohérence commits ↔ tâches
- Qualité de la documentation livrée

## Commandes utiles

```bash
git checkout -b feature/ma-tache
# … travail …
git add .
git commit -m "feat(scope): description"
git push -u origin feature/ma-tache
```
