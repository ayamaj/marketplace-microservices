FROM node:20-alpine
WORKDIR /app
COPY api-gateway/package*.json ./
RUN npm install --omit=dev
COPY api-gateway/ ./
COPY proto /proto
ENV NODE_ENV=production
ENV PORT=8080
EXPOSE 8080
CMD ["node", "src/index.js"]
