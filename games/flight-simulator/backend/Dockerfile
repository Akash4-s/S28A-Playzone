# Build context = games/flight-simulator (so the shared contracts are available)
FROM node:20-alpine AS build
WORKDIR /app
COPY shared-contracts ./shared-contracts
RUN cd shared-contracts && npm install && npm run build
COPY backend ./backend
RUN cd backend && npm install && npm run build

FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production FLIGHT_PORT=3051 FLIGHT_DATA_DIR=/data
COPY --from=build /app/shared-contracts ./shared-contracts
COPY --from=build /app/backend ./backend
WORKDIR /app/backend
EXPOSE 3051
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://localhost:3051/health || exit 1
CMD ["node", "dist/main.js"]
