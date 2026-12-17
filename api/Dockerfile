# Use Node.js 22
FROM node:22-alpine
# Set working directory
WORKDIR /app
# Create logs directory
RUN mkdir -p logs
# Copy package files, Copies host's package.json to container
COPY package*.json ./
# Dev compose passes NODE_ENV=development so nodemon is installed.
# Published and prod images omit devDependencies.
ARG NODE_ENV=production
RUN if [ "$NODE_ENV" = "production" ]; then npm ci --omit=dev; else npm ci; fi
# Copy source code
COPY src/ ./src/
# Node is PID 1 so a real exit restarts the container.
CMD ["node", "src/index.js"]