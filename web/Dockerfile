FROM node:22-alpine AS build
WORKDIR /app
RUN npm install react@18.3.1 react-dom@18.3.1 esbuild@0.25.5
COPY app.jsx .
RUN ./node_modules/.bin/esbuild app.jsx --bundle --minify --outfile=app.js
FROM nginx:alpine
RUN apk add --no-cache \
    'busybox>=1.37.0-r35' \
    'busybox-binsh>=1.37.0-r35' \
    'ssl_client>=1.37.0-r35'
COPY default.conf /etc/nginx/conf.d/default.conf
COPY index.html /usr/share/nginx/html/
COPY --from=build /app/app.js /usr/share/nginx/html/
COPY assets/ /usr/share/nginx/html/assets/
