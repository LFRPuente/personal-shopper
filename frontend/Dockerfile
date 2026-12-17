FROM node:24-alpine AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

ARG VITE_API_URL=
ARG VITE_COMMIT_SHA=unknown
ENV VITE_API_URL=${VITE_API_URL}
ENV VITE_COMMIT_SHA=${VITE_COMMIT_SHA}

RUN test -n "$VITE_COMMIT_SHA" && test "$VITE_COMMIT_SHA" != "unknown" && npm run build

FROM nginx:1.27-alpine

RUN apk add --no-cache libcap \
    && sed -i '/^user /d' /etc/nginx/nginx.conf \
    && sed -i 's|/var/run/nginx.pid|/tmp/nginx.pid|g; s|/run/nginx.pid|/tmp/nginx.pid|g' /etc/nginx/nginx.conf \
    && setcap cap_net_bind_service=+ep /usr/sbin/nginx \
    && mkdir -p /var/cache/nginx /var/log/nginx /var/www/media \
    && chown -R nginx:nginx /var/cache/nginx /var/log/nginx /etc/nginx/conf.d /usr/share/nginx/html

COPY --chown=nginx:nginx nginx.conf /etc/nginx/conf.d/default.conf
COPY --chown=nginx:nginx --from=build /app/dist /usr/share/nginx/html

USER nginx

EXPOSE 80
