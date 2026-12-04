# Production runtime template. Do NOT deploy with real personal/financial data before security, TLS and legal review.
FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000 DB_PATH=/app/data/sellerguard.sqlite
COPY --chown=node:node . /app
RUN mkdir -p /app/data && chown -R node:node /app/data
USER node
EXPOSE 3000
CMD ["node", "server.js"]
