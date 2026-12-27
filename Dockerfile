FROM oven/bun:1-alpine AS build
RUN apk upgrade --no-cache
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
ENV NITRO_PRESET=node-server
RUN bun run build

FROM node:26-alpine
# The date keys the build cache so this layer installs today's OS fixes; AppJet keeps it current on deploy.
RUN echo "os-refresh 2026-12-26" && apk upgrade --no-cache
WORKDIR /app
COPY --from=build /app/.output ./.output
COPY --from=build /app/.env ./.env
COPY --from=build /app/start-server.mjs ./start-server.mjs
ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000
RUN mkdir -p /app /home/appjet && chown -R 10001:10001 /app /home/appjet
ENV HOME=/home/appjet
USER 10001:10001
CMD ["node", "start-server.mjs"]
