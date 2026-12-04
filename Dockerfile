# Build stage: install dependencies and compile the Next.js app.
FROM public.ecr.aws/docker/library/node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# Run stage: only the standalone server output.
FROM public.ecr.aws/docker/library/node:22-slim
# The Lambda Web Adapter lets this ordinary web server run on AWS Lambda,
# with response streaming so results reach the page as they are produced.
COPY --from=public.ecr.aws/awsguardians/aws-lambda-adapter:0.9.1 /lambda-adapter /opt/extensions/lambda-adapter
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 \
    AWS_LWA_INVOKE_MODE=response_stream AWS_LWA_READINESS_CHECK_PATH=/icon.png
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
EXPOSE 3000
CMD ["node", "server.js"]
