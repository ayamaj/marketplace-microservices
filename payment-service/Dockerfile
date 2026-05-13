FROM node:20-alpine
WORKDIR /app
COPY payment-service/package*.json ./
RUN npm install --omit=dev
COPY payment-service/ ./
COPY proto /proto
ENV NODE_ENV=production
ENV PORT=3004
ENV GRPC_PORT=50054
EXPOSE 3004 50054
CMD ["node", "src/index.js"]
