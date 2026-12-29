# 점핑볼

- `server/` 순위 서버 (Cloudflare Workers + D1). `main`에 `server/`가 바뀌면 `.github/workflows/deploy-server.yml`이 테스트 후 배포.
- `ait/` 토스 앱인토스 번들 소스. `cd ait && npm install && npm run build` → `jumpingball.ait`
- `onestore/` 원스토어 웹게임판. `cd onestore && node build.mjs` → `dist/` (토스 소스 `ait/`에서 뽑음)
