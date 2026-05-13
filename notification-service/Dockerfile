FROM node:20-alpine
WORKDIR /app
COPY notification-service/package*.json ./
RUN npm install --omit=dev
COPY notification-service/ ./
COPY proto /proto
ENV NODE_ENV=production
ENV GRPC_PORT=50055
EXPOSE 50055
CMD ["node", "src/index.js"]
