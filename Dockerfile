FROM node:24-alpine AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./

FROM base AS dependencies
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

FROM base AS build
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY app ./app
COPY lib ./lib
COPY components ./components
COPY scripts ./scripts
COPY worker ./worker
COPY tsconfig.json next.config.mjs postcss.config.mjs proxy.ts ./
RUN DATABASE_URL=postgres://localhost/build npm run build && rm -rf .next/cache

FROM base AS runtime
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
ENV NODE_ENV=production
COPY --from=dependencies /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/.next ./.next
COPY lib ./lib
COPY worker ./worker
COPY scripts ./scripts
COPY tsconfig.json next.config.mjs ./
RUN chmod a+r package.json package-lock.json tsconfig.json next.config.mjs && chmod -R a+rX lib worker scripts
USER node
EXPOSE 3000
HEALTHCHECK --interval=20s --timeout=5s --retries=5 CMD node -e "fetch('http://127.0.0.1:3000/api/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","node_modules/next/dist/bin/next","start","-H","0.0.0.0"]
