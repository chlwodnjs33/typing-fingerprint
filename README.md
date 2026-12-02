# 타이핑 노트 · Smartphone Typing Fieldnotes

iPhone Safari 우선의 영어 문장 따라 쓰기 실험용 모바일 웹입니다. 입력·삭제·선택 교체·커서 이동·페이지 전환을 원본 이벤트로 저장하고, 문장별 재생과 JSON/CSV 내보내기를 제공합니다. ML 추론이나 앱 자체의 자동교정은 하지 않습니다.

**같은 공용 URL을 참가자 모두에게 전달하면 됩니다.** 기본 화면에서 동의 → 기기 정보·짧은 설문 → 타이핑 순서로 바로 참여합니다. 참가자 번호는 자동으로 배정하고 같은 휴대폰·브라우저에서 다음 참여를 연결합니다. 연구자용 `/?admin`에서는 수집 현황과 내보내기를 확인할 수 있습니다. 연구자 접근 코드는 서버 PC의 `.tools/fingerprint-admin-key.txt`에 있습니다. [수집 절차와 데이터 설명](docs/fingerprint-v2.md)을 확인하세요. 기존 개인 링크와 `/?manual`, v1의 `/?legacy`도 계속 지원합니다.

## 지금 실행하기 (Windows)

현재 작업 PC에는 프로젝트 전용 Python 환경, Node.js와 프런트엔드 빌드를 준비했습니다.

1. **`start.cmd`를 실행**하거나 프로젝트 폴더의 PowerShell에서 아래 명령을 실행합니다.
2. PC에서는 **http://localhost:8000** 을 엽니다.
3. 휴대폰을 PC와 같은 Wi-Fi에 연결한 뒤, 터미널에 표시된 `Phone (same Wi-Fi): http://...:8000` 주소를 Safari에서 엽니다.
4. 서버 터미널은 켜 둡니다. 종료는 `Ctrl+C`입니다.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start.ps1
```

여러 IP가 표시되면 PC의 Wi-Fi IPv4 주소를 사용합니다. 연결이 안 되면 Windows 방화벽의 해당 Python 프로세스에 대한 **개인 네트워크** 허용과 Wi-Fi의 기기 간 통신 허용 여부를 확인합니다. 휴대폰에서 `localhost`는 휴대폰 자신이므로 PC 주소를 써야 합니다.

외부 네트워크에서 접속할 때는 **`start-public.cmd`**를 실행해 임시 HTTPS 주소를 만듭니다. 주소 확인은 `public-status.cmd`, 종료는 `stop-public.cmd`입니다. PC를 켜 두어야 하며 터널 재시작 시 주소가 바뀔 수 있습니다. 자세한 내용은 [외부 접속 안내](docs/public-access.md)를 확인하세요. 서버가 정적 빌드를 함께 제공하므로 Node 서버를 따로 실행할 필요는 없습니다.

## 다른 PC에서 설치

Python 3.11 이상과 Node.js 22.12 이상을 설치한 뒤:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start.ps1
```

현재 의존성은 `backend/requirements-lock.txt`, `frontend/package-lock.json`에 고정되어 있습니다. `.tools`의 Node는 현재 PC에서만 사용하는 프로젝트 전용 도구이며 Git에 포함하지 않습니다.

프런트엔드 변경 후:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\build.ps1
```

개발 모드는 별도 터미널에서 서버와 Vite를 실행합니다. Vite의 `/api` 프록시가 FastAPI로 전달합니다.

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --reload --port 8000
# 다른 터미널
cd frontend
npm run dev
```

## 실험 흐름

참가자 코드 → 회차·문장 세트·키보드 설정 → 동의 → 안내 → 문장 입력 → 완료 버튼 → 다음 문장 → 세션 완료.

- 실제 이름 대신 `U001` 같은 연구용 코드를 사용합니다.
- 기본 A/B/C 세트는 각각 8문장의 **예시**이며 통계적으로 균형을 검증한 연구용 세트가 아닙니다.
- `기기 확인` (`PILOT`) 세트는 `hello`, `hello`, `thank` 세 문장입니다.
- 자동 수정·예측 텍스트 설정은 **참가자 자기 보고**입니다. OS 설정을 자동 감지한 값이 아닙니다.
- `autocorrect_setting=on`이면 입력창에 `autocorrect=on`, 나머지는 `off`를 요청합니다. HTML 속성만으로 실제 OS 동작이 보장되지는 않습니다. `spellcheck=false`, `autocomplete=off`, `autocapitalize=off`를 사용합니다.
- Enter는 일반 입력으로 남기며 제출은 화면의 완료 버튼으로만 합니다. 입력 문자열을 정규화·잘라내기·교정하지 않습니다.
- 새로고침 후 `이어서 진행하기`로 같은 문장을 복구합니다. 이미 완료를 누른 문장은 수정하지 않고 동일한 제출을 재시도합니다.
- 최초 세션 생성과 다음 문장 시작에는 서버 연결이 필요합니다. 현재 문장 입력 중 통신이 끊기면 기기에 기록하고 재전송합니다. 오프라인에서 새로운 페이지 로딩을 보장하는 PWA/service worker는 포함하지 않습니다.

## 구조

```text
frontend/src/
  App.tsx       참가자·안내·입력·복구·완료 화면
  logger.ts     textarea native event 기록 (입력값을 React로 제어하지 않음)
  buffer.ts     로컬 영속화, 50개/2초/제출/백그라운드 전송, ACK 처리
  storage.ts    IndexedDB: state / events / outbox
backend/app/
  main.py       API, 세션 접근, 제출 검증, 정적 웹 제공
  models.py     SQLAlchemy 모델
  schemas.py    Pydantic 입력 검증
  replay.py     순서·시간·snapshot 연속성과 제출 문자열 검증
backend/scripts/
  import_prompts.py
  export_session.py
analysis/replay_trials.py
data/prompts/   A/B/C/PILOT CSV
docs/experiment_protocol.md
tests/backend/ · frontend/tests/ · frontend/e2e/
```

## 데이터 저장과 일관성

기본 DB: **`data/typing.db`**. 서버 시작 시 테이블 및 기본 문장 세트를 준비합니다. `DATABASE_URL`로 위치를 바꿀 수 있습니다. SQLite WAL을 사용하므로 실행 중에는 `typing.db-wal` 등 파일도 존재할 수 있습니다. 백업은 서버를 정지한 뒤 하거나 SQLite backup API를 사용합니다. OneDrive 동기화 폴더에 있는 실행 중 DB를 여러 PC에서 동시에 열지 않습니다.

| 테이블 | 주요 내용 |
| --- | --- |
| participants | 익명 참가자 코드, 생성 시각 |
| sessions | 참가자, 회차, 조건, 기기·설정 metadata, 문장 세트 snapshot, 시작/종료 시각, 접근 토큰 해시 |
| prompts | 문장 ID, 세트, 순서, 원문 |
| trials | 세션, 문장, 순서, 제출 문자열, 시간, 완료 여부, 최종 이벤트 개수 |
| events | 이벤트 ID, 문장 ID, 순서, 상대 시각, 종류, 검증된 원본 JSON payload, 서버 수신 시각 |

이벤트의 모든 세부 필드는 `events.payload`에 JSON으로 저장합니다. 이벤트 ID와 `(trial_id, event_index)`가 모두 유일합니다. 동일 이벤트의 재전송은 허용하고 내용이 다른 재전송은 `409`로 거절합니다. 원본을 수정하는 API는 없습니다. 문장 세트도 기존 ID의 내용을 덮어쓰지 않습니다.

입력창에서 관측한 전체 문자열·선택 범위를 각 이벤트에 남깁니다. `beforeinput`의 `text_after`는 아직 알 수 없으므로 `null`입니다. `input`은 마지막으로 관측한 상태와 변경 후 문자열을 저장합니다. mutation 이벤트 없이 다른 시점에 문자열 변화가 발견되면 **`snapshot_reconcile`**로 명시하고 이유를 남깁니다. 이는 누락된 실제 동작을 알아냈다는 뜻이 아니며 분석 품질 경고입니다.

제출은 다음 순서를 지킵니다.

1. 최종 snapshot과 `submit` 이벤트를 고정하고 입력창을 잠급니다.
2. 이벤트를 IndexedDB에 저장합니다.
3. 배치를 서버로 보내고 ACK된 ID만 outbox에서 지웁니다. 원본 로컬 events는 유지합니다.
4. 서버가 이벤트 개수, 연속 인덱스, 단조 증가 시각, snapshot 연결, 최종 문자열을 검증합니다.
5. 제출 성공 후에만 다음 문장을 시작합니다.

세션·문장 ID와 토큰은 요청 전에 로컬에 저장하므로 응답이 유실되어도 같은 요청으로 복구할 수 있습니다. 입력창 밖의 키 입력·클립보드 내용·다른 앱 입력은 수집하지 않습니다. 문서 수준에서는 실험 중 visibility/page lifecycle과 해당 입력창의 selection만 기록합니다. 완료 시점 이후의 이벤트는 이전 문장에 추가하지 않습니다.

페이지가 숨겨지거나 `pagehide`가 발생하면 IndexedDB에 쓰는 중인 이벤트를 같은 탭의 sessionStorage에도 동기적으로 보관합니다. 일반 새로고침 후 이 보조 기록을 먼저 복구하고 같은 이벤트 ID로 재전송합니다. 강제 종료로 lifecycle 이벤트 자체가 발생하지 않거나 브라우저 저장 공간이 소진된 경우까지 보장하는 것은 아닙니다.

## 시간과 해석

- `client_timestamp_ms`: 문장 시작 기준 `performance.now()` 상대 시각.
- `wall_timestamp_ms`, `time_origin_ms`, `document_id`: 페이지 재시작과 시간 기준 구분.
- 새로고침 후에는 마지막 저장 시각과 벽시계 경과를 기준으로 상대 시각을 이어 붙이고 `resume` 이벤트를 남깁니다. 페이지를 넘는 경과 시간은 벽시계 변화의 영향을 받을 수 있습니다. 정확한 입력 간격 분석은 document 구간별로 수행합니다.
- `server_received_at`: 서버가 해당 이벤트를 처음 저장한 UTC 시각. 입력 시각의 대체값이 아닙니다.
- 선택 범위는 DOM 표준인 **UTF-16 code unit** 단위입니다.
- `insertReplacementText`만으로 수동 수정과 자동교정을 확정 구분하지 않습니다. 입력 변화 간격을 물리 키 간격/키 유지 시간으로 해석하지 않습니다.
- pointer/touch 좌표는 **앱 입력창의 viewport 좌표**입니다. OS 가상 키보드 키 좌표가 아닙니다.

## 문장 가져오기

```powershell
.\.venv\Scripts\python.exe -m backend.scripts.import_prompts data/prompts/set_A.csv
```

CSV 열: `prompt_id,set_id,order_index,sentence`. 문장을 바꾸려면 새 prompt ID와 새 set ID를 사용합니다. 세션에는 시작 당시 문장 내용을 별도로 저장해 나중에도 제시 문장을 확인할 수 있습니다.

## 내보내기 및 재생

참여 완료 화면에서 본인 세션의 JSON을 받을 수 있습니다. 연구자는 로컬 서버 DB에서 미완료 세션까지 CSV/JSON으로 추출할 수 있습니다. 세션 UUID는 다운로드 JSON의 `session.session_id` 또는 DB에서 확인합니다.

```powershell
.\.venv\Scripts\python.exe -m backend.scripts.export_session --session SESSION_UUID
.\.venv\Scripts\python.exe analysis/replay_trials.py data/exports/SESSION_UUID.json --history
```

본 실험 분석(마일스톤 계획: 5문장 묶음, 특징 12개, A/B/C/D, LR/SVM/RF, Day 2 선택 → Day 3 평가)은 [본 실험 분석](docs/study.md)을 참고하세요: `.\.venv\Scripts\python.exe analysis/study.py --db data/typing.db`. 문장별 점수 결합·EER·고정 텍스트 모델 등 추가 분석은 [분석 파이프라인](docs/analysis.md)에 있습니다.

출력: 원본 JSON, events CSV, trials CSV, session metadata JSON. 분석용 기본 원본은 `null`·숫자·문자열 구분을 보존하는 JSON입니다. CSV는 스프레드시트로 재저장하지 않고 코드로 읽는 것을 권장합니다. `replay_trials.py`는 원본을 바꾸지 않고 실패하면 종료 코드 1을 반환합니다.

## API

`POST /api/participants`, `POST /api/sessions`, `GET /api/sessions/{id}`, `POST /api/sessions/{id}/complete`, `GET /api/prompt-sets`, `GET /api/prompts/set/{set}`, `POST /api/trials/start`, `POST /api/trials/{id}/submit`, `POST /api/events/batch`, `GET /api/sessions/{id}/export`.

세션별 읽기·쓰기에는 `Authorization: Bearer <token>`이 필요합니다. 참가자의 비밀번호는 받지 않으며 브라우저에서 무작위 토큰을 생성하고 서버에는 해시만 저장합니다. 토큰은 연구 데이터 export에 포함하지 않습니다. 초기 세션 생성에는 계정 인증을 요구하지 않습니다. 이 구성은 공개 서비스의 가입·운영자 인증·사용량 제한을 대체하지 않습니다.

## 검증

```powershell
.\.venv\Scripts\python.exe -m pytest tests/backend -q
cd frontend
npm test
npm run build
# 처음 한 번 테스트 브라우저 설치
npx playwright install chromium webkit
npm run test:e2e
```

현재 PC의 프로젝트 전용 Node/브라우저 경로를 사용하는 경우:

```powershell
$env:PATH = (Resolve-Path .tools/node-v22.22.0-win-x64).Path + ';' + $env:PATH
$env:PLAYWRIGHT_BROWSERS_PATH = (Resolve-Path .tools/browsers).Path
cd frontend
npm run test:e2e
```

브라우저 테스트는 8001 포트와 별도의 `.tools/e2e.db`를 사용합니다. 실제 연구 DB와 섞이지 않습니다. WebKit 자동화는 실제 iPhone Safari/키보드 검증을 대신하지 않습니다. **기기 파일럿 절차는 [실험 프로토콜](docs/experiment_protocol.md)을 따릅니다.**

## 남아 있는 범위와 한계

- 실제 iPhone 기기 검증과 3~5명 파일럿은 아직 수행하지 않았습니다.
- iOS 강제 종료 직전 IndexedDB transaction 미완료분, OS가 앱에 전달하지 않은 중간 변경, 브라우저 저장소 삭제까지 무손실이라고 보장하지 않습니다.
- 동일 세션은 한 탭에서 진행합니다. 여러 탭·여러 기기의 동시 편집은 지원하지 않습니다. 서버는 이벤트 충돌을 거절합니다.
- 로컬 기록은 자동 삭제하지 않습니다. 연구자가 서버 export를 확인한 뒤 Safari 사이트 데이터 삭제로 기기의 기록을 지울 수 있습니다. 미전송 데이터가 있으면 먼저 복구해야 합니다.
- 문장별 배경 전환·blur·resume 구간은 후속 분석에서 구분해야 합니다.
- 설치형 앱/PWA, 공개 호스팅, ML 전처리·학습, 커스텀 키보드, 한글 입력 실험, 관리자 대시보드는 구현 범위에 포함하지 않았습니다.

참고: [원본 모바일 명세](docs/source_mobile_spec.md), [MDN beforeinput](https://developer.mozilla.org/en-US/docs/Web/API/Element/beforeinput_event), [MDN beforeunload](https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeunload_event).
