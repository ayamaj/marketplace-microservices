import path from 'path';
import { fileURLToPath } from 'url';
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROTO_DIR = path.join(__dirname, '../../proto');

const loaderOpts = {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true,
};

function loadPackage(protoFile) {
  const def = protoLoader.loadSync(path.join(PROTO_DIR, protoFile), loaderOpts);
  return grpc.loadPackageDefinition(def);
}

const authPkg = loadPackage('auth.proto').auth;
const productPkg = loadPackage('product.proto').product;
const orderPkg = loadPackage('order.proto').order;
const paymentPkg = loadPackage('payment.proto').payment;
const notificationPkg = loadPackage('notification.proto').notification;

const creds = grpc.credentials.createInsecure();

export const GRPC_AUTH = process.env.GRPC_AUTH || 'localhost:50051';
export const GRPC_PRODUCT = process.env.GRPC_PRODUCT || 'localhost:50052';
export const GRPC_ORDER = process.env.GRPC_ORDER || 'localhost:50053';
export const GRPC_PAYMENT = process.env.GRPC_PAYMENT || 'localhost:50054';
export const GRPC_NOTIFICATION = process.env.GRPC_NOTIFICATION || 'localhost:50055';

export const authClient = new authPkg.AuthService(GRPC_AUTH, creds);
export const productClient = new productPkg.ProductService(GRPC_PRODUCT, creds);
export const orderClient = new orderPkg.OrderService(GRPC_ORDER, creds);
export const cartClient = new orderPkg.CartService(GRPC_ORDER, creds);
export const paymentClient = new paymentPkg.PaymentService(GRPC_PAYMENT, creds);
export const notificationClient = new notificationPkg.NotificationService(GRPC_NOTIFICATION, creds);

export function grpcCall(client, method, request) {
  return new Promise((resolve, reject) => {
    client[method](request, (err, res) => (err ? reject(err) : resolve(res)));
  });
}

export function mapGrpcProduct(p) {
  if (!p?.id) return null;
  return {
    id: p.id,
    title: p.title ?? '',
    description: p.description ?? '',
    price: Number(p.price ?? 0),
    stock: Number(p.stock ?? 0),
    category: p.category ?? '',
    sellerId: p.seller_id ?? p.sellerId ?? '',
    image: p.image ?? '',
  };
}

export function mapGrpcOrder(o) {
  if (!o?.id) return null;
  let items = [];
  try {
    items = JSON.parse(o.items_json || '[]');
  } catch {
    /* */
  }
  return {
    id: o.id,
    userId: o.user_id,
    items,
    total: o.total,
    status: o.status,
    createdAt: o.created_at,
  };
}

export function mapGrpcPayment(p) {
  if (!p?.id) return null;
  return {
    id: p.id,
    orderId: p.order_id,
    amount: p.amount,
    status: p.status,
    paymentMethod: p.payment_method,
    createdAt: p.created_at,
  };
}

export function mapGrpcNotification(e) {
  let payload = null;
  try {
    payload = JSON.parse(e.payload_json || '{}');
  } catch {
    /* */
  }
  return {
    id: e.id,
    type: e.type,
    recipient: e.recipient_email,
    payload,
    createdAt: e.created_at,
  };
}

export function parseCartItems(itemsJson) {
  try {
    return JSON.parse(itemsJson || '[]');
  } catch {
    return [];
  }
}
