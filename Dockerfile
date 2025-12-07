FROM node:18

WORKDIR /app

COPY package*.json ./

RUN npm install

COPY . .

RUN mkdir -p /app/cache

EXPOSE 3000

CMD ["node", "--inspect=0.0.0.0:9229", "main.js", "-h", "0.0.0.0", "-p", "3000", "-c", "./cache"]