# NoulBot

로블록스 그룹 관리 · 계정 인증 · 보안 · 경제 시스템을 한 번에 다루는 디스코드 봇입니다.
**TypeScript** + **discord.js v14** + **Roblox Open Cloud API** 로 만들었고, 슬래시 명령어는 전부 한국어입니다.

- 5개 분류 **99개 슬래시 명령어** + 채팅 포인트 자동 적립 = **100개 기능** → [ROADMAP.md](ROADMAP.md)
- 네이티브 모듈 없이 동작하는 **JSON 파일 저장소** (Windows 에서도 `npm install` 실패 없음)
- 분류별 상세 로그, 안티어뷰징/안티레이드, 감사 로그 감시, 포인트 경제·상점

## 명령어 한눈에 보기

| 분류 | 명령어 |
| --- | --- |
| 🔐 인증 | `/인증` `/인증해제` `/인증확인` `/재인증` `/동기화` `/강제인증` `/강제인증해제` `/인증로그` `/부계정차단` `/다중계정조회` |
| 🛡️ 보안 | `/블랙리스트추가` `/블랙리스트해제` `/블랙리스트목록` `/그룹추방` `/대량승급감지` `/감사로그감시` `/로벅스지출알림` `/역할잠금` `/명령어권한설정` `/보안점검` `/안티어뷰징` `/상세로그설정` `/경고` `/경고해제` `/경고목록` `/인증통계` `/경고초기화` `/닉네임동기화` `/계정연결기록` `/위험유저조회` `/보안잠금` |
| 👑 그룹 | `/그룹정보` `/직급목록` `/직급변경` `/승급` `/강등` `/대량직급변경` `/가입대기목록` `/그룹통계` `/직급별멤버` `/유저직급조회` `/그룹가입여부` `/그룹직급초기화` `/도움말` `/그룹검색` `/그룹자금` `/부대원목록` `/부대통계` `/승급기록` `/비인증목록` `/부대명언` `/활동왕` `/호출` `/건의` |
| 👤 유저 | `/유저정보` `/아바타` `/착용아이템` `/친구목록` `/소속그룹` `/뱃지조회` `/닉네임기록` `/인벤토리조회` `/온라인상태` `/출석체크` `/서버정보` `/봇정보` `/유저검색` `/내정보` `/계정나이` `/경험치조회` `/레벨랭킹` `/칭호목록` |
| 🎮 재미·경제 | `/아바타배틀` `/그룹운세` `/랜덤게임추천` `/유저매칭` `/추첨` `/퀴즈` `/명예의전당` `/칭호뽑기` `/가위바위보` `/그룹기념일` `/지갑` `/상점` `/가방` `/동전던지기` `/주사위` `/슬롯머신` `/블랙잭` `/송금` `/포인트지급` `/일일미션` `/홀짝` `/하이로우` `/보물상자` `/낚시` `/도감` `/결투` `/복권` |

> 채팅 포인트는 명령어 없이 자동 적립됩니다. (`/안티어뷰징 설정` 으로 쿨타임·포인트 조절)

## 준비물

- **Node.js 18 이상** (20 LTS 권장)
- **디스코드 애플리케이션** — [Developer Portal](https://discord.com/developers/applications) 에서 Bot 생성
  - Bot → **SERVER MEMBERS INTENT** 켜기 (입장 감지·역할 잠금에 필요)
  - Bot → **MESSAGE CONTENT INTENT** 켜기 (채팅 포인트·도배 감지에 필요)
- **Roblox Open Cloud API 키 1개** — 그룹 관리용. [Creator Dashboard > Credentials](https://create.roblox.com/dashboard/credentials) 에서 만들고, 그룹 대상으로 `group:read` · `group:write` · `legacy-group:manage` · `user.advanced:read` 스코프를 줍니다. 키를 만든 계정은 그룹에서 **멤버 관리 권한**과 대상자보다 **높은 직급**이 필요합니다.
- 봇 초대 링크 (역할 관리 권한 포함):
  `https://discord.com/oauth2/authorize?client_id=<DISCORD_CLIENT_ID>&permissions=268435456&scope=bot%20applications.commands`
  - 인증 역할을 지급하려면 봇의 역할을 서버에서 **인증 역할보다 위**로 올려 주세요.

## 설치

```bash
git clone https://github.com/junsyoutu1212-jpg/NoulBot.git
cd NoulBot
npm install
cp .env.example .env
```

## `.env` 설정

| 변수 | 필수 | 설명 |
| --- | --- | --- |
| `DISCORD_TOKEN` | ✅ | 봇 토큰 |
| `DISCORD_CLIENT_ID` | ✅ (명령어 등록) | 애플리케이션 ID |
| `DISCORD_GUILD_ID` | 권장 | 명령어를 등록할 서버 ID (있으면 길드 명령어로 즉시 반영, 없으면 전역) |
| `ROBLOX_API_KEY` | ✅ | 그룹 관리용 **Roblox Open Cloud API 키** |
| `ROBLOX_GROUP_ID` | ✅ | 그룹 ID (그룹 주소의 숫자) |
| `VERIFIED_ROLE_ID` | 권장 | 인증을 마친 사용자에게 줄 디스코드 역할 ID |
| `ADMIN_ROLE_ID` | 권장 | 관리자 명령을 허용할 역할 ID (여러 개는 쉼표로 구분, 없으면 "역할 관리" 권한으로 판정) |
| `DATA_DIR` | 선택 | 데이터 파일 위치 (기본 `./data`) |

### Roblox Open Cloud API 키 준비

1. 그룹 관리 권한이 있는 로블록스 계정으로 [Creator Dashboard > Credentials](https://create.roblox.com/dashboard/credentials) 에 접속
2. **Create API Key** → 이름 입력 → **Add API System** 에서 `Groups` 선택
3. 그룹 ID 를 대상으로 추가하고 아래 스코프를 체크

| 스코프 | 쓰는 곳 |
| --- | --- |
| `group:read` | 그룹 역할·가입 요청 읽기 (`/직급목록`, `/가입대기목록`) |
| `group:write` | 직급 변경·가입 요청 처리 (`/직급변경`, `/승급`, `/강등`, `/대량직급변경`) |
| `legacy-group:manage` | 그룹 감사 로그 (`/감사로그감시`, `/대량승급감지`, `/로벅스지출알림`) |
| `user.advanced:read` | 프로필 소개(About) 읽기 (`/인증 코드 확인`) |

4. 발급된 키를 `.env` 의 `ROBLOX_API_KEY=` 뒤에 붙여 넣기

> ⚠️ 이 키는 **그룹 관리 권한을 가진 비밀 값**입니다. 공개 저장소·스크린샷·채팅에 올리지 마세요.
> 키는 언제든 Creator Dashboard 에서 폐기(revoke)할 수 있습니다.

### 인증에 필요한 소개(About) 읽기

로블록스는 2026년 8월부터 공개 API 에서 다른 사용자의 프로필 소개(`description`)를 빈 값으로 보냅니다.
그래서 `/인증` 코드 확인은 Open Cloud `GET /cloud/v2/users/{id}` 의 `about` 필드를 읽습니다.
- API 키에 `user.advanced:read` 스코프가 필요합니다.
- 사용자가 프로필 소개의 공개 범위를 "모든 사용자"로 두어야 읽을 수 있습니다. (2026-12-07 부터 적용되는 Roblox 설정)
- 읽지 못하면 `/인증 확인` 이 그 이유를 안내합니다.

## 명령어 등록

```bash
npm run deploy
```

`DISCORD_GUILD_ID` 를 넣으면 그 서버에 길드 명령어로 즉시 등록되고, 비우면 전역(global) 명령어로 등록되어 보이기까지 몇 분~최대 1시간 걸릴 수 있습니다.
명령어를 추가·수정하면 다시 실행해 주세요. (99개 등록, 디스코드 한도 100개 이내)

## 실행

```bash
# 개발 (TypeScript 바로 실행)
npm run dev

# 배포
npm run build   # tsc → dist/
npm start       # node dist/index.js
```

정상 출력 예시:

```
[명령어] /인증 (auth)
[명령어] /직급변경 (group)
...
[명령어] 총 99개 로드
[NoulBot] Open Cloud API 연결 확인: <그룹명> (1,234명)
[NoulBot] 디스코드 로그인 완료: NoulBot#0000 (서버 1개)
[감시] 백그라운드 감시를 시작했습니다.
```

## 테스트

코드를 고친 뒤에는 아래 명령으로 전체 테스트를 돌려 주세요.

```bash
npm test        # node:test + tsx — 627개 테스트
npm run typecheck   # 타입 검사만 (tsc --noEmit)
```

- `tests/unit/*.test.ts` 에 저장소·경제·보안·인증·로블록스 래퍼·감시·이벤트·명령어·레벨/미션/낚시 테스트가 있습니다.
- 99개 슬래시 명령어가 모두 로드되는지, 이름이 중복되지 않는지, `data.toJSON()` 이 디스코드 규격에 맞는지도 검사합니다.
- 디스코드/로블록스에 실제로 접속하지 않습니다. `tests/helpers/fakes.ts` 의 가짜 상호작용과 `tests/helpers/roblox.ts` 의 **가짜 HTTP(fetch) 서버**로 동작합니다. 실제 URL 조립과 응답 해석은 `tests/unit/roblox.test.ts` 가 문서 기준 응답으로 검증합니다.
- 테스트는 임시 폴더(`os.tmpdir()`)에만 데이터를 쓰므로 `data/noulbot.json` 을 건드리지 않습니다.
- `npm run build` 는 `src/` 만 컴파일합니다. (`tsconfig.json` 의 `include`/`exclude` 에 `tests` 제외) Wispbyte 512MB 환경에서 빌드가 무거워지지 않습니다.

## 폴더 구조

```
NoulBot
├── .env.example
├── package.json
├── tsconfig.json            # strict, src → dist (tests 는 빌드 제외)
├── ROADMAP.md               # 100개 기능 로드맵
├── data/                    # 실행 중 자동 생성 (noulbot.json)
├── tests                    # node:test 자동 테스트 (627개)
│   ├── helpers/             # 가짜 디스코드 상호작용·가짜 로블록스 HTTP
│   └── unit/                # 저장소·서비스·이벤트·명령어 테스트
└── src
    ├── index.ts             # 진입점: 설정 검증, 명령어/이벤트 등록, 감시 시작
    ├── deploy-commands.ts   # 슬래시 명령어 등록 (npm run deploy)
    ├── types/command.ts     # BotCommand / BotConfig / Client 확장
    ├── lib
    │   ├── commandLoader.ts # 명령어 자동 로드 (폴더 = 카테고리)
    │   ├── constants.ts     # 색상·포맷 도우미
    │   └── guards.ts        # 권한·대상·응답 도우미
    ├── events
    │   ├── interactionCreate.ts  # 명령 라우터 (블랙리스트·역할 제한·로그)
    │   ├── messageCreate.ts      # 채팅 포인트 + 도배/매크로 감지
    │   ├── guildMemberAdd.ts     # 레이드 감지 + 인증 자동 동기화
    │   └── guildMemberUpdate.ts  # 역할 잠금 회수
    ├── services
    │   ├── store.ts         # JSON 영구 저장소 (인증·블랙리스트·지갑·로그·설정)
    │   ├── logger.ts        # 분류별 상세 임베드 로그
    │   ├── security.ts      # 안티어뷰징·레이드 자동 잠금
    │   ├── roblox.ts        # Roblox Open Cloud API + 공개 Web API 래퍼 (fetch)
    │   ├── verification.ts  # 인증 코드 발급/확인
    │   ├── economy.ts       # 포인트·베팅 한도·상점 구매
    │   └── monitors.ts      # 감사 로그 감시 (백그라운드)
    └── commands
        ├── auth/            # 인증 10
        ├── security/        # 보안 21
        ├── group/           # 그룹 23
        ├── user/            # 유저 18
        └── fun/             # 재미·경제 27
```

## 데이터 저장

- 모든 기록은 `data/noulbot.json` 에 **원자적으로** 저장됩니다. (임시 파일 → rename)
- 네이티브 모듈이 필요 없어 Windows 에서도 빌드 도구 없이 설치됩니다.
- `DATA_DIR` 로 위치를 바꿀 수 있습니다. 파일을 지우면 모든 기록이 초기화됩니다.
- 저장 항목: 인증 연결·대기 코드, 블랙리스트, 서버 설정(로그 채널·명령 권한·잠긴 역할·안티어뷰징·감시), 지갑·상점·칭호, 최근 로그 1000건, 레이드 상태, 유저 경고

## 알아 둘 점

- **인증 흐름**: `/인증 시작 닉네임` → 프로필 **소개(About)** 에 코드 입력 → `/인증 확인`
- **Open Cloud 지원 범위** — 아래는 Open Cloud 가 공식 제공하지 않아 봇이 안내 문구만 보여 줍니다.
  - 그룹 추방(`/그룹추방`) → Roblox 그룹 페이지에서 직접 처리
  - 그룹 자금 조회(`/그룹자금`) → 그룹 페이지 Payouts 화면에서 확인
- **로그인 없이 막힌 공개 API** — 친구 목록(`/친구목록`)·뱃지(`/뱃지조회`)는 Roblox 가 2026년 공개 API 인증 정책으로 막았습니다. 명령어는 막힌 이유를 안내합니다.
- **베팅**은 하루 한도(`/안티어뷰징 설정 베팅한도`)를 넘으면 자동으로 막힙니다.
- **레이드 자동 잠금**은 서버 인증 수준을 10분간 "높음"으로 올렸다가 되돌립니다.
- **날짜 경계**는 기본 `Asia/Seoul` 기준이라 자정(00:00 KST)에 출석·하루 베팅 한도가 초기화됩니다. (`BOT_TIME_ZONE` 으로 변경 가능)
- 저장 파일이 손상되면 지우지 않고 `noulbot.json.corrupt-<시각>` 으로 백업한 뒤 빈 저장소로 시작합니다.
- **경고**는 `/경고` 로 부여하고 `/경고목록` 으로 확인합니다. 누적 3회가 되면 봇이 **멤버 타임아웃** 권한을 가진 경우 10분 타임아웃을 걸며, `/경고해제` 로 지웁니다.
- **감사 로그 감시**는 `/감사로그감시 켜기` 로 켜야 동작하며, 30초마다 설정 주기를 확인합니다.
- 일부 재미 명령어(`/아바타배틀`, `/그룹운세`)는 실제 대전이 아니라 재미용 가상 결과입니다.
- `/직급별멤버` 는 Roblox 가 `roleId` 필터를 무시하는 경우 Open Cloud 필터(`group:read`)로 재시도하고, 그것도 안 되면 공개 API 를 커서로 넘기며 `role` 정보로 직접 걸러냅니다. 그래서 아주 큰 그룹에서는 일부만 표시될 수 있고, footer 에 `일부만 확인` 이 붙습니다.
- `/보안잠금` 이 켜져 있으면 직급·인증·경제 명령이 `/보안잠금 해제` 전까지 막힙니다.

## 라이선스

[MIT](LICENSE)
