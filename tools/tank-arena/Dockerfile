FROM node:24-bookworm-slim
WORKDIR /app/tools/tank-arena
COPY tools/tank-arena/package.json ./
COPY tools/tank-arena/server ./server
COPY games/tank-arena /app/games/tank-arena
RUN mkdir -p /data && chown node:node /data
ENV HOST=0.0.0.0 PORT=4180 ARENA_DB=/data/season-v2.sqlite
EXPOSE 4180
USER node
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD ["node", "-e", "fetch('http://127.0.0.1:4180/api/config').then(r=>r.json()).then(c=>process.exit(c.mode==='cloud'&&c.script&&!c.human?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "server/main.js", "--cloud"]
