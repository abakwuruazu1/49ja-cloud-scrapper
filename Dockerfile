FROM ghcr.io/puppeteer/puppeteer:21.0.0

WORKDIR /app
COPY package.json .
RUN npm install --omit=dev
COPY . .

ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true
ENV PORT=3000

EXPOSE 3000
CMD ["node", "server.js"]
