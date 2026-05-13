# Documentation GraphQL

Endpoint : `POST http://localhost:8080/graphql`  
Header optionnel : `Authorization: Bearer <JWT>` (obligatoire pour la mutation `createProduct` si l’utilisateur est un **vendeur** ; un **admin** peut fixer `sellerId`).

## Exemple de requête (lecture)

```graphql
query {
  products {
    title
    price
    stock
  }
}
```

## Exemple avec recherche / catégorie

```graphql
query {
  products(search: "laptop", category: "Électronique") {
    id
    title
    price
    stock
    category
    sellerId
  }
}
```

## Détail produit

```graphql
query {
  product(id: "UUID-ICI") {
    id
    title
    description
    price
  }
}
```

## Mutation création produit

Réservée aux rôles **seller** ou **admin** (JWT). Pour un vendeur, le `sellerId` GRPC est forcé à l’identifiant du token.

```graphql
mutation {
  createProduct(
    title: "Laptop"
    description: "16 Go RAM"
    price: 2500
    stock: 3
    category: "Électronique"
    sellerId: "00000000-0000-0000-0000-000000000000"
  ) {
    id
    title
    price
  }
}
```

La passerelle appelle le microservice **product** via **gRPC** (`ProductService`).

## Mutation login

```graphql
mutation {
  login(email: "client@local.test", password: "client123") {
    token
    role
    userId
    email
  }
}
```

## Mutation register

```graphql
mutation {
  register(
    username: "client2"
    email: "client2@local.test"
    password: "pwd"
    role: "client"
  ) {
    id
    username
    role
  }
}
```

## Query myOrders (Bearer requis)

```graphql
query {
  myOrders {
    id
    total
    status
    createdAt
    items {
      productId
      quantity
      unitPrice
    }
  }
}
```

## Query order(id)

```graphql
query {
  order(id: "ORDER-UUID") {
    id
    total
    status
  }
}
```
