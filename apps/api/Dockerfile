FROM node:24-bookworm-slim
WORKDIR /app
COPY --chmod=644 apps/api/package*.json ./
RUN npm ci --omit=dev
COPY --chown=node:node apps/api/*.mjs ./
COPY --chown=node:node db/migrations ./migrations
ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["node", "server.mjs"]
