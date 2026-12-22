FROM node:22-alpine
WORKDIR /app
COPY tests/frontend/package.json tests/frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tests/frontend/vitest.config.mjs ./
COPY tests/frontend/shop.test.jsx tests/frontend/
COPY web/app.jsx web/
CMD ["npm", "run", "test:coverage"]
