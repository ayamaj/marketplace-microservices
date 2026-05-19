import express from 'express';
import cors from 'cors';
import bodyParser from 'body-parser';
import { ApolloServer } from '@apollo/server';
import { expressMiddleware } from '@apollo/server/express4';
import { gql } from 'graphql-tag';
import jwt from 'jsonwebtoken';
import {
  authClient,
  productClient,
  orderClient,
  cartClient,
  paymentClient,
  grpcCall,
  mapGrpcProduct,
  mapGrpcOrder,
} from './grpc-clients.js';
import { mountRestRoutes } from './rest-routes.js';
import { resolveUserEmail } from '../../shared/user-email.mjs';

const PORT = Number(process.env.PORT || 8080);
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-in-production';
const AUTH_URL = process.env.AUTH_URL || 'http://localhost:3001';

async function attachUserEmail(req) {
  let email = String(req.user?.email || '').trim().toLowerCase();
  if (!email) {
    const h = req.headers.authorization;
    if (h?.startsWith('Bearer ')) {
      try {
        const p = jwt.decode(h.slice(7));
        email = String(p?.email || '').trim().toLowerCase();
      } catch {
        /* */
      }
    }
  }
  if (!email && req.user?.sub) {
    email = await resolveUserEmail(req.user.sub, '');
  }
  if (email) req.user.email = email;
}

function authMiddleware(req, res, next) {
  const h = req.headers.authorization;
  if (!h?.startsWith('Bearer ')) return res.status(401).json({ error: 'Non autorisé' });
  const token = h.slice(7);
  grpcCall(authClient, 'ValidateToken', { token })
    .then(async (r) => {
      if (!r.valid) return res.status(401).json({ error: 'Token invalide' });
      req.user = { sub: r.user_id, role: r.role, email: r.email || '' };
      await attachUserEmail(req);
      next();
    })
    .catch(async () => {
      try {
        const p = jwt.verify(token, JWT_SECRET);
        req.user = { sub: p.sub, role: p.role, email: p.email || '' };
        await attachUserEmail(req);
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
      const r = await grpcCall(orderClient, 'ListOrders', { user_id: ctx.user.id });
      return (r.orders || []).map(mapGrpcOrder).filter(Boolean);
    },
    order: async (_root, args, ctx) => {
      if (!ctx.user) throw await gqlError('Authentification requise', 'UNAUTHENTICATED');
      const r = await grpcCall(orderClient, 'GetOrder', { id: args.id });
      const o = mapGrpcOrder(r);
      if (!o) return null;
      if (ctx.user.role !== 'admin' && o.userId !== ctx.user.id) {
        throw await gqlError('Accès interdit', 'FORBIDDEN');
      }
      return o;
    },
  },
  Mutation: {
    register: async (_root, args) => {
      const r = await grpcCall(authClient, 'Register', {
        username: args.username,
        email: args.email,
        password: args.password,
        role: args.role || 'client',
      });
      if (!r.success) throw await gqlError(r.message || 'Inscription échouée');
      return { id: r.user_id, username: args.username, email: args.email, role: args.role || 'client' };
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

const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '10mb' }));
app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && 'body' in err) {
    return res.status(400).json({ error: 'Corps JSON invalide' });
  }
  next(err);
});

app.get('/', (_req, res) => {
  res.json({
    service: 'marketplace-api',
    ok: true,
    message: 'API Marketplace — interface web sur http://localhost:5173',
    links: {
      health: '/health',
      graphql: '/graphql',
      products: '/products',
      authLogin: 'POST /auth/login',
      frontend: 'http://localhost:5173',
    },
  });
});

app.get('/health', (_req, res) =>
  res.json({
    service: 'api-gateway',
    ok: true,
    grpc: true,
    kafka: process.env.KAFKA_ENABLED !== 'false',
  })
);

mountRestRoutes(app, { authMiddleware, adminOnly });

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
    console.log(`API Gateway REST (gRPC) http://localhost:${PORT}`);
    console.log(`GraphQL (gRPC) http://localhost:${PORT}/graphql`);
  });
}

bootstrap().catch((e) => {
  console.error(e);
  process.exit(1);
});
