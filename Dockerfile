FROM node:20-slim

WORKDIR /app

# Install Git and curl. GitHub dependencies are fetched over HTTPS so the
# container does not need an SSH client or a configured SSH key.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates git curl \
    && rm -rf /var/lib/apt/lists/* \
    && git config --global url."https://github.com/".insteadOf "ssh://git@github.com/"

COPY package*.json ./
# The postinstall hook runs during npm install, so its script must be present first.
COPY scripts/ ./scripts/

RUN npm install --production

COPY . .

RUN mkdir -p /tmp/savage-sessions/qr /tmp/savage-sessions/pair

EXPOSE 5000

ENV PORT=5000
ENV NODE_ENV=production

HEALTHCHECK --interval=30s --timeout=10s --start-period=15s --retries=3 \
  CMD curl -f http://localhost:5000/health || exit 1

CMD ["node", "index.js"]
