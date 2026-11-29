# Imagen del servicio del lab 15. Se construye desde la raíz del repositorio:
#   docker build -f labs/15-despliegue/Dockerfile -t mostrador-webhook .
#   docker run --rm -p 8080:8080 -e GROQ_API_KEY -e WEBHOOK_SECRET mostrador-webhook
FROM node:22-slim

WORKDIR /app
RUN corepack enable

# Primero solo los manifiestos: mientras no cambien, la capa de dependencias se reutiliza.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY labs/package.json labs/package.json
COPY site/package.json site/package.json
RUN pnpm install --frozen-lockfile --filter curso-agentes-labs

# Después el código: el kit y este laboratorio. Nada de .env.
COPY labs/tsconfig.json labs/tsconfig.json
COPY labs/kit labs/kit
COPY labs/15-despliegue labs/15-despliegue

WORKDIR /app/labs
ENV NODE_ENV=production PORT=8080
EXPOSE 8080

# Usuario sin privilegios que ya trae la imagen oficial de Node.
USER node

# La plataforma usa esta comprobación para saber si puede enviarle tráfico.
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + process.env.PORT + '/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"

# Forma exec y sin gestor de paquetes en medio: Node es el proceso 1 y recibe SIGTERM directamente.
CMD ["node", "--import", "tsx", "15-despliegue/src/main.ts"]
