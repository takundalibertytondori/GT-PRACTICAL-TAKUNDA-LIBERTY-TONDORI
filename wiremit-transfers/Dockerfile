# Wiremit transfers API
FROM node:22-alpine

ENV NODE_ENV=production
WORKDIR /app

# Install dependencies first, in their own layer, so code changes
# don't force a full reinstall. `npm ci` installs exactly the lockfile.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY src ./src

# Don't run as root inside the container.
USER node

EXPOSE 3000

# Docker marks the container unhealthy if /health fails (e.g. DB down).
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/health || exit 1

CMD ["node", "src/server.js"]
