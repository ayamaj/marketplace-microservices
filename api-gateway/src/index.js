import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import bodyParser from 'body-parser';
import { ApolloServer } from '@apollo/server';
import { expressMiddleware } from '@apollo/server/express4';
import { gql } from 'graphql-tag';
import { createProxyMiddleware } from 'http-proxy-middleware';
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import jwt from 'jsonwebtoken';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8080);
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-in-production';
const AUTH_URL = process.env.AUTH_URL || 'http://localhost:3001';
const PRODUCT_URL = process.env.PRODUCT_URL || 'http://localhost:3002';
const ORDER_URL = process.env.ORDER_URL || 'http://localhost:3003';
const PAYMENT_URL = process.env.PAYMENT_URL || 'http://localhost:3004';
const NOTIFICATION_URL = process.env.NOTIFICATION_URL || 'http://localhost:3005';
const GRPC_AUTH = process.env.GRPC_AUTH || 'localhost:50051';
const GRPC_PRODUCT = process.env.GRPC_PRODUCT || 'localhost:50052';

const PROTO_DIR = path.join(__dirname, '../../proto');
const authDef = protoLoader.loadSync(path.join(PROTO_DIR, 'auth.proto'), {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true,
});
const productDef = protoLoader.loadSync(path.join(PROTO_DIR, 'product.proto'), {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true,
});
const authProto = grpc.loadPackageDefinition(authDef).auth;
const productProto = grpc.loadPackageDefinition(productDef).product;

const authClient = new authProto.AuthService(`${GRPC_AUTH}`, grpc.credentials.createInsecure());
const productClient = new productProto.ProductService(`${GRPC_PRODUCT}`, grpc.credentials.createInsecure());

function grpcCall(client, method, request) {
  return new Promise((resolve, reject) => {
    client[method](request, (err, res) => (err ? reject(err) : resolve(res)));
  });
}

function authMiddleware(req, res, next) {
  const h = req.headers.authorization;
  if (!h?.startsWith('Bearer ')) return res.status(401).json({ error: 'Non autorisé' });
  const token = h.slice(7);
  grpcCall(authClient, 'ValidateToken', { token })
    .then((r) => {
      if (!r.valid) return res.status(401).json({ error: 'Token invalide' });
      req.user = { sub: r.user_id, role: r.role, email: r.email };
      next();
    })
    .catch(() => {
      try {
        const p = jwt.verify(token, JWT_SECRET);
        req.user = { sub: p.sub, role: p.role, email: p.email };
        next();
      } catch {
        res.status(401).json({ error: 'Token invalide' });
      }
    });
}

function adminOnly(req, res, next) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Admin requis' });
  next();
}

const typeDefs = gql`
  type Product {
    id: ID!
    title: String!
    description: String
    price: Float!
    stock: Int!
    category: String!
    sellerId: String!
    image: String
  }
  type OrderItem {
    productId: String!
    quantity: Int!
    unitPrice: Float!
  }
  type Order {
    id: ID!
    userId: String!
    items: [OrderItem!]!
    total: Float!
    status: String!
    createdAt: String!
  }
  type AuthPayload {
    token: String!
    role: String!
    userId: String!
    email: String!
  }
  type User {
    id: ID!
    username: String!
    email: String!
    role: String!
  }
  type Query {
    products(search: String, category: String): [Product!]!
    product(id: ID!): Product
    myOrders: [Order!]!
    order(id: ID!): Order
  }
  type Mutation {
    register(username: String!, email: String!, password: String!, role: String): User
    login(email: String!, password: String!): AuthPayload
    createProduct(
      title: String!
      description: String
      price: Float!
      stock: Int
      category: String!
      sellerId: String
      image: String
    ): Product
  }
`;

async function gqlError(message, code = 'BAD_REQUEST') {
  const { GraphQLError } = await import('graphql');
  return new GraphQLError(message, { extensions: { code } });
}

const resolvers = {
  Query: {
    products: async (_root, args) => {
      const res = await grpcCall(productClient, 'ListProducts', {
        search: args.search || '',
        category: args.category || '',
      });
      return (res.products || []).map(mapGrpcProduct);
    },
    product: async (_root, args) => {
      const res = await grpcCall(productClient, 'GetProduct', { id: args.id });
      if (!res.id) return null;
      return mapGrpcProduct(res);
    },
    myOrders: async (_root, _args, ctx) => {
      if (!ctx.user) throw await gqlError('Authentification requise', 'UNAUTHENTICATED');
      const r = await fetch(`${ORDER_URL}/orders?userId=${encodeURIComponent(ctx.user.id)}`);
      const data = await r.json().catch(() => []);
      return Array.isArray(data) ? data : [];
    },
    order: async (_root, args, ctx) => {
      if (!ctx.user) throw await gqlError('Authentification requise', 'UNAUTHENTICATED');
      const r = await fetch(`${ORDER_URL}/orders/${args.id}`);
      if (!r.ok) return null;
      const o = await r.json();
      if (ctx.user.role !== 'admin' && o.userId !== ctx.user.id) {
        throw await gqlError('Accès interdit', 'FORBIDDEN');
      }
      return o;
    },
  },
  Mutation: {
    register: async (_root, args) => {
      const r = await fetch(`${AUTH_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: args.username,
          email: args.email,
          password: args.password,
          role: args.role || 'client',
        }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw await gqlError(data.error || 'Inscription échouée');
      return { id: data.id, username: data.username, email: data.email, role: data.role };
    },
    login: async (_root, args) => {
      const r = await grpcCall(authClient, 'Login', { email: args.email, password: args.password });
      if (!r.success) throw await gqlError('Identifiants invalides', 'UNAUTHENTICATED');
      return { token: r.token, role: r.role, userId: r.user_id, email: args.email };
    },
    createProduct: async (_root, args, ctx) => {
      if (!ctx.user || (ctx.user.role !== 'seller' && ctx.user.role !== 'admin')) {
        throw await gqlError('Vendeur ou admin requis', 'FORBIDDEN');
      }
      const sellerId = ctx.user.role === 'seller' ? ctx.user.id : args.sellerId || ctx.user.id;
      const res = await grpcCall(productClient, 'CreateProduct', {
        title: args.title,
        description: args.description || '',
        price: args.price,
        stock: args.stock ?? 0,
        category: args.category,
        seller_id: sellerId,
        image: args.image || '',
      });
      return mapGrpcProduct(res);
    },
  },
};

function mapGrpcProduct(p) {
  return {
    id: p.id,
    title: p.title,
    description: p.description,
    price: p.price,
    stock: p.stock,
    category: p.category,
    sellerId: p.seller_id,
    image: p.image,
  };
}

const app = express();
app.use(cors({ origin: true, credentials: true }));

app.get('/health', (_req, res) => res.json({ service: 'api-gateway', ok: true }));

function proxy(target, prefixes) {
  return createProxyMiddleware({
    target,
    changeOrigin: true,
    pathFilter: (path) => prefixes.some((p) => path === p || path.startsWith(`${p}/`) || path.startsWith(`${p}?`)),
  });
}

app.use(proxy(AUTH_URL, ['/auth']));
app.use(proxy(PRODUCT_URL, ['/products', '/categories', '/uploads']));
app.use(proxy(ORDER_URL, ['/cart', '/orders']));
app.use(proxy(PAYMENT_URL, ['/payments']));
app.use(proxy(NOTIFICATION_URL, ['/notifications']));

app.delete('/admin/auth/user/:id', authMiddleware, adminOnly, async (req, res) => {
  const r = await fetch(`${AUTH_URL}/auth/user/${req.params.id}`, {
    method: 'DELETE',
    headers: { Authorization: req.headers.authorization },
  });
  const j = await r.json().catch(() => ({}));
  res.status(r.status).json(j);
});

async function bootstrap() {
  const apollo = new ApolloServer({ typeDefs, resolvers });
  await apollo.start();

  app.use(
    '/graphql',
    cors({ origin: true }),
    bodyParser.json(),
    expressMiddleware(apollo, {
      context: async ({ req }) => {
        const auth = req.headers.authorization || '';
        let user = null;
        if (auth.startsWith('Bearer ')) {
          try {
            const r = await grpcCall(authClient, 'ValidateToken', { token: auth.slice(7) });
            if (r.valid) user = { id: r.user_id, role: r.role, email: r.email };
          } catch {
            /* */
          }
        }
        return { user, auth };
      },
    })
  );

  app.listen(PORT, () => {
    console.log(`API Gateway REST+proxy http://localhost:${PORT}`);
    console.log(`GraphQL http://localhost:${PORT}/graphql`);
  });
}

bootstrap().catch((e) => {
  console.error(e);
  process.exit(1);
});
