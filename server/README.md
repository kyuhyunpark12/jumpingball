# 점핑볼 서버

판별 순위 API(Cloudflare Workers + D1)와 플레이 기록 수집(Queue → BigQuery). 설계는 「점핑볼 서버 설계」 문서를 따름.

## 0.9.5 (난이도 계단, 새 블록)

- 물리에 꿀(`H`, 1.3칸만 튐), 구름(`-`, 위에서만 밟힘), 비눗방울(`O`, 닿으면 3.2칸 위로, 2초 뒤 다시 생김), 바람 기둥(`U`, 안에서 위로 떠오름, 최대 초속 7칸) 추가. 기존 블록 동작은 그대로라 오늘의 맵 12개 해시는 0.9.4와 같음.
- 1~30판 전부 새 맵. 생성기 버전 7: 판 번호마다 쓸 수 있는 블록이 정해짐(`TT.ORDER`, `TT.plan`).
- 테스트 37개.

## 0.9.4 (두 월드)

- 물리에 젤리 블록(`J`, 밟으면 4.3칸 튐)과 반딧불 블록(`F`, 게임 시간 2.4초마다 1.6초 켜지고 0.8초 꺼짐, 공이 있는 자리엔 안 켜짐)이 추가됨. 기존 블록 동작은 그대로라 오늘의 맵 12개는 해시·재생 결과가 0.9.3과 같음.
- 1~30판 중 25판에 새 블록이 들어가서 맵 해시와 기준 시간이 바뀜. 생성기는 버전 6(월드별 방, 못 깨는 방 `pitstar` 제거).
- 테스트 34개(새 블록 물리 2개, 6판·17판 재생 검증 2개 추가).

## 구성

| 파일 | 하는 일 |
|---|---|
| `src/index.js` | 라우터, CORS, 예약 작업(15분마다 다음 판 미리 만들기, 매일 03:17 KST 정리) |
| `src/auth.js` | 토스 게임 유저 해시 검증(mTLS), HMAC만 저장, 24시간 토큰, 자동 닉네임 |
| `src/stages.js` | 판 키(`s31`, `d20261229`), 맵·기준 시간·해시. 게임 코드로 만들고 참조 해시와 다르면 저장 거부 |
| `src/runs.js` | 판 시작·결과. 서버 점수 계산, 서버 시계 검사, 입력 재생, 최고점 갱신 |
| `src/replay.js` | 입력 기록을 게임 물리(`TT.step`, 1/240초)로 다시 돌려 확인 |
| `src/boards.js` | 상위 N, 내 등수(10점 구간 집계), 내 주변 |
| `src/events.js`, `src/bq.js` | 이벤트 검사, 중복 방지 id, Queue 소비자, BigQuery insertAll, 탈퇴자 삭제 |
| `src/shared/game.js` | **자동 생성.** 프로토타입의 물리와 맵 생성기 코드를 그대로 뽑은 것 |
| `src/shared/ref_hashes.js` | **자동 생성.** node와 Chromium에서 같게 나온 v7 맵 해시(31~200판, 오늘의 맵 12개, 1~30판) |
| `migrations/0001_init.sql` | D1 테이블 6개 |
| `migrations/0004_curve.sql` | 0.9.5: 같은 이유로 1~30판·생성 판 저장 맵을 다시 지움 |
| `migrations/0003_worlds.sql` | 0.9.4: 1~30판·생성 판 저장 맵을 지워서 새 게임 코드로 다시 만들게 함 (오늘의 맵·기록은 그대로) |
| `bigquery/setup.sql`, `schema.json` | 이벤트 테이블(날짜 분할, 180일), 대시보드용 `events_flat` 뷰(중복 제거) |
| `scripts/vendor.mjs` | 프로토타입 HTML에서 `game.js`, `ref_hashes.js`를 다시 만듦 |
| `scripts/seed.mjs` | 1~N판과 앞으로 31일치 오늘의 스테이지를 SQL로 미리 만듦 |
| `scripts/check-hashes.mjs` | 서버가 만든 31~200판·오늘의 맵 해시를 참조와 대조 |
| `scripts/loadtest.mjs` | 로컬 동시 접속 부하 테스트 |

## API

모두 HTTPS JSON. `POST /v1/session` 말고는 `Authorization: Bearer <token>`.

| 메서드·경로 | 요청 | 응답 |
|---|---|---|
| `POST /v1/session` | `hash`(getUserKeyForGame), `appVersion`, `os` | `token`, `nick`, `listed`, `serverTime`, `dailyKey`, `physVersion`, `genVersion` |
| `GET /v1/stages/{key}` | | `mapHash`, `par`, `stars`, `max`, `genVersion` |
| `POST /v1/runs` | `stage`, `mapHash`(또는 `mh`), 31판부터 `genVersion`(또는 `gv`, 지금 7) | `runId`, `startedAt` |
| `POST /v1/runs/{runId}/finish` | `result`(clear·fail·quit), `t`, `got`, `deaths`, `inputs` | `status`, `score`, `starPts`, `bonus`, `best`, `improved`, `rank`, `of`, `pct`, `top`, `around`, `total`, `verified` |
| `GET /v1/boards/{key}?top=3&around=2` | | `top`, `me`, `around`, `of`, `pct`, `asOf` |
| `POST /v1/events` | `events[]`(최대 200개, 64KB), `appVersion`, `os` | 202 `accepted`, `dropped` |
| `GET` / `DELETE /v1/me` | | 판별 최고점 / 삭제 |
| `/v1/admin/held`, `/ban`, `/rebuild` | `ADMIN_TOKEN` 필요 | 보류·거부 기록, 정지·해제, 구간 집계 재계산 |

`inputs` 형식: `{v:1, ticks, d:[[tick, dir], ...]}`. 클리어한 마지막 시도의 틱 수와, 방향(-1·0·1)이 바뀐 틱만 적음. 1분 판에 1~2KB.

결과 `status`:
- `ok`: 반영됨. `verified: true`면 입력 재생까지 맞음.
- `pending`: 보류. 상위 100위급인데 `inputs`가 없거나(`needs_inputs`), 기준 시간의 0.6배보다 빠른데 재생을 못 함(`too_fast`).
- `rejected`: 거부. `clock`(실제 경과 시간이 짧음), `replay_time`·`replay_stars`·`replay_no_clear`(재생 결과가 다름), `map_changed`, `inputs_*`.
- 같은 결과를 다시 보내면 처음 응답을 그대로 돌려주고(`repeat: true`) 두 번 세지 않음. 오프라인으로 쌓였다 보내는 결과는 7일까지 받음.

오류: `map_mismatch`(서버 해시를 같이 줌), `gen_version`(서버 버전을 같이 줌), `daily_closed`, `stage_not_ready`, `rate_limited`(`retry-after`), `toss_rejected`, `banned`.

## 점수와 조작 방지

- 점수는 서버가 계산: `got × 100 + round(1000 × clamp((par×3 − t)/(par×2), 0, 1))`. 게임 `scoreOf()`와 같음. 보낸 점수 숫자는 무시.
- `got ≤ 별 수`, `제출 시각 − 시작 시각 ≥ t ÷ 1.4 − 2초`.
- 최고점을 갱신하는 기록 중 상위 100위 안, 기준 시간 0.6배보다 빠른 기록, 무작위 5%는 입력 재생. 재생한 시간으로 점수를 다시 매김.
- 상위 100위와 오늘의 스테이지 입력 기록은 R2에 보관. 최고점이 아닌 기록은 30일 뒤 삭제.
- 토스 검증 전(토스 API가 막혔을 때) 유저는 플레이와 기록은 되고 순위에만 안 보임. 다음 세션에서 검증되면 바로 올라감.
- 횟수 제한: 세션 IP당 분당 10, 판 시작 유저당 분당 20, 이벤트 묶음 분당 30, 조회 분당 120.
- 31판부터는 생성기 버전이 7이 아니거나 맵 해시가 다르면 시작을 거부. 서버가 만든 맵이 참조 해시와 다르면 저장 자체를 안 함.
- 같은 점수는 시간이 짧은 쪽, 그다음 먼저 낸 쪽이 위.

## 로컬 실행과 테스트

```sh
npm install
npm test                       # 27개, Miniflare(workerd + 로컬 D1·R2·Queue·Rate limit) + BigQuery 가짜 서버
node scripts/loadtest.mjs 300 2
node scripts/check-hashes.mjs 31 200
```

게임이 바뀌면(물리, 맵, 생성기) 먼저 다시 뽑기:

```sh
node scripts/vendor.mjs path/to/prototype/index.html path/to/map_hashes_v7.json
npm test
```

## 배포 (계정을 만든 뒤)

1. **Cloudflare**: 계정 만들고 Workers 유료 플랜($5/월) 켜기. 생성 판 하나 만드는 데 CPU 최대 3초라 무료 플랜(10ms)으론 안 됨.
2. `npx wrangler login`
3. 리소스 만들기
   ```sh
   npx wrangler d1 create jumpingball --location apac      # 나온 database_id를 wrangler.toml에
   npx wrangler r2 bucket create jumpingball-inputs
   npx wrangler queues create jumpingball-events
   npx wrangler queues create jumpingball-events-dlq
   ```
4. **토스 mTLS**: 앱인토스 콘솔(개발 > mTLS 인증서)에서 인증서를 받아 올리기. 나온 id를 `wrangler.toml`의 `certificate_id`에.
   ```sh
   npx wrangler mtls-certificate upload --cert toss.pem --key toss.key --name toss
   ```
5. `wrangler.toml`의 `APP_NAME`(앱인토스 미니앱 이름), `BQ_PROJECT` 채우기.
6. **Google Cloud**: 프로젝트 만들고 BigQuery 켜기 → `bigquery/setup.sql`의 `YOUR_PROJECT`를 바꿔 콘솔에서 실행 → 서비스 계정을 만들어 이 데이터셋에 `BigQuery Data Editor`, 프로젝트에 `BigQuery Job User` 주고 JSON 키 받기.
7. 비밀값 넣기 (코드나 파일에 두지 말 것)
   ```sh
   openssl rand -base64 32 | npx wrangler secret put TOKEN_SECRET
   openssl rand -base64 32 | npx wrangler secret put HASH_SECRET
   openssl rand -base64 24 | npx wrangler secret put ADMIN_TOKEN
   npx wrangler secret put BQ_SA_KEY < service-account.json
   ```
   `HASH_SECRET`은 한 번 정하면 바꾸지 말 것. 바꾸면 기존 유저가 전부 새 유저가 됨.
8. 테이블 만들고 판 미리 넣기
   ```sh
   npx wrangler d1 migrations apply jumpingball --remote
   node scripts/seed.mjs 1 200 > seed.sql
   npx wrangler d1 execute jumpingball --remote --file seed.sql
   ```
9. `npx wrangler deploy` → `https://jumpingball-api.<계정>.workers.dev/v1/health` 확인. 자체 도메인은 Cloudflare 대시보드에서 연결.

## 게임 쪽에 필요한 변경 (프로토타입은 안 고침)

- 판 시작에 `POST /v1/runs`, 클리어 화면에서 `finish`를 기다리는 비동기 순위(1.5초 넘으면 "불러오는 중", 실패하면 내 점수만).
- 게임 루프의 `TT.step(st, DT, d)` 호출마다 틱을 세고 방향이 바뀔 때만 `[tick, d]`를 기록. 재시도(`retry()`) 때 기록을 비움.
- `TTLog.setSender`를 `POST /v1/events`에 연결. 이벤트마다 `eid`(기기 uid + 순번)를 붙이면 가장 확실함. 없으면 서버가 이벤트 내용으로 id를 만들어 같은 이벤트를 한 번만 저장.
- 토스 리더보드에는 응답의 `total`(검증된 판별 최고점 합계)을 올리기. 기기에서 더한 값 말고.

## 로컬에서 확인 못 한 것 (실제 계정이 있어야 함)

- 토스 해시 검증 API의 실제 응답 형식과 mTLS 연결. 지금은 2xx면 성공, 400·401이면 거부로 처리.
- BigQuery 실제 쓰기: `JSON` 열에 문자열로 넣는 insertAll, `setup.sql`의 뷰 문법, 탈퇴자 DELETE(스트리밍 버퍼 90분 제약). 로컬은 서명 검사까지 하는 가짜 서버로만 확인.
- Cloudflare 실제 Rate Limiting 동작(위치별로 따로 셈), 서울에서 D1 응답 시간, 예약 작업 CPU 한도.
- 부하 테스트는 한 대의 로컬 workerd 기준이라 실제 처리량과 다름. 실제 병목은 D1 쓰기 하나.
- 서버 node/workerd 재생 결과가 아이폰 WebKit 기록과 정확히 같은지(실기기 기록으로 한 번 맞춰봐야 함).
