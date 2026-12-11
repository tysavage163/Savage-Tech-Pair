FROM node:20-slim

WORKDIR /app

# npm needs Git to install the GitHub-hosted Savage dependencies.
# curl is used by the container healthcheck below.
RUN apt-get update \
    && apt-get install -y --no-install-recommends git curl \
    && rm -rf /var/lib/apt/lists/*

COPY package*.json ./

RUN npm install --production

COPY . .

RUN mkdir -p /tmp/savage-sessions/qr /tmp/savage-sessions/pair

EXPOSE 5000

ENV PORT=5000
ENV NODE_ENV=production

HEALTHCHECK --interval=30s --timeout=10s --start-period=15s --retries=3 \
  CMD curl -f http://localhost:5000/health || exit 1

CMD ["node", "index.js"]
