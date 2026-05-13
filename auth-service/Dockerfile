FROM node:20-alpine
WORKDIR /app
RUN apk add --no-cache python3 make g++
COPY auth-service/package*.json ./
RUN npm install --omit=dev
COPY auth-service/ ./
COPY proto /proto
ENV NODE_ENV=production
ENV PORT=3001
ENV GRPC_PORT=50051
EXPOSE 3001 50051
CMD ["node", "src/index.js"]
