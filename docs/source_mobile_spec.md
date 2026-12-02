# Smartphone Typing Data Collection App
## Implementation Specification for Codex

> 목적: 머신러닝 팀 프로젝트를 위한 **스마트폰 타이핑 행동 데이터 수집용 모바일 웹앱**을 구현한다.  
> 현재 연구 주제는 “개인별 오타 패턴 기반 자동교정”에서 “개인별 자동교정 개입 판단” 등으로 일부 수정될 수 있으므로, 앱은 특정 ML 모델이나 특정 자동교정 방식에 종속되지 않도록 설계한다.
>
> 핵심 목표는 **스마트폰에서 사용자가 영어 문장을 입력하는 전체 과정을 최대한 손실 없이 기록하고, 이후 오프라인에서 오타·수정 행동·입력 속도·개인 패턴 등을 재구성할 수 있도록 하는 것**이다.

---

# 0. 최우선 원칙

이 앱의 1차 목적은 **자동교정 구현이 아니라 데이터 수집**이다.

MVP에서는 다음을 하지 않는다.

- 실시간 자동교정
- 실시간 맞춤법 검사
- 오타 빨간 밑줄
- 교정 후보 표시
- 정답 여부 즉시 피드백
- ML 추론
- 오타를 실시간으로 라벨링

MVP에서는 다음만 수행한다.

```text
Target sentence 표시
        ↓
사용자가 스마트폰 기본 영문 키보드로 자연스럽게 입력
        ↓
입력 문자열 변화 / 삭제 / 수정 / 커서 이동 / 시간 기록
        ↓
Raw Event Log 저장
        ↓
실험 종료
        ↓
Offline preprocessing
        ↓
ML-ready Dataset 생성
```

가장 중요한 원칙:

> **Collect rich raw behavior first.  
> Define features later.  
> Train models last.**

---

# 1. 초기 실험 환경

초기 구현은 다음 환경을 기준으로 한다.

- Device: Smartphone
- Primary target device: iPhone
- App type: Mobile Web App
- Browser: Safari 우선
- Keyboard: iPhone 기본 영문 QWERTY 키보드
- Language: English
- Task: 제시 문장 따라 입력하기
- Autocorrect: 가능하면 실험 조건에 맞게 제어/기록
- Predictive text / spell correction: 실험 조건에 맞게 통제
- Korean IME: 초기 범위 제외
- Android: 추후 호환성 확인

---

# 2. 스마트폰 버전에서 중요한 차이

PC 물리 키보드 버전처럼 다음 정보에 의존하지 않는다.

```text
keydown
keyup
event.code
physical key position
key hold duration
```

모바일 가상 키보드에서는 이런 이벤트가 항상 안정적으로 제공된다고 가정하지 않는다.

따라서 핵심 데이터는 다음이다.

```text
beforeinput
input
text_before
text_after
inputType
data
selectionStart
selectionEnd
timestamp
focus / blur
click / touch
submitted_text
```

즉, **어떤 물리 키를 눌렀는가보다 실제 텍스트가 어떻게 변했는가**를 중심으로 기록한다.

---

# 3. 연구 방향 변화에 대응 가능한 앱 구조

이 Raw Data Collector 하나로 향후 다음 연구를 모두 지원할 수 있어야 한다.

## A. 개인별 오타 패턴 분석

```text
오타 종류
문자 치환 패턴
삭제/삽입/순서 뒤바뀜
개인별 반복 오류
```

## B. 개인화 교정 후보 Ranking

```text
오타
↓
후보 생성
↓
Typo + Language + Personal Feature
↓
ML
↓
교정 후보 순위
```

## C. 자동교정 개입 여부 판단

```text
현재 입력 상태
+ 타이핑 속도
+ 수정 행동
+ 개인 history
↓
ML
↓
KEEP / SUGGEST / AUTOCORRECT
```

## D. 사용자가 직접 수정할지 예측

```text
오타 발생
+ 현재 입력 행동
+ 개인 과거 행동
↓
ML
↓
직접 수정 / 그냥 넘어감
```

---

# 4. 전체 사용자 흐름

```text
Participant Entry
        ↓
Session Setup
        ↓
Instructions
        ↓
Typing Trial 1
        ↓
Typing Trial 2
        ↓
...
        ↓
Typing Trial N
        ↓
Session Complete
```

---

# 5. Participant 화면

입력 항목:

```text
Participant ID
Session
Device Type
Optional Note
```

예:

```text
Participant ID
[ U001 ]

Session
[ Day 1 ]

Device
[ iPhone ]

[ Start ]
```

실명은 저장하지 않는다.

권장 ID:

```text
U001
U002
U003
```

---

# 6. Session 정보

Session 시작 시 저장:

```text
participant_id
session_id
session_date
condition
prompt_set_id

user_agent
screen_width
screen_height
device_pixel_ratio
language
timezone_offset
```

가능하면 사용자가 직접 입력:

```text
device_model
keyboard_language
```

예:

```text
iPhone 16
English (US)
```

---

# 7. Instruction 화면

표시 문구 예시:

```text
화면에 제시되는 영어 문장을 평소처럼 입력하세요.

- 평소 입력하는 속도로 입력하세요.
- 오타가 발생하면 평소처럼 수정해도 됩니다.
- 일부러 오타를 만들지 마세요.
- 일부러 천천히 입력하지 마세요.
- 문장 입력이 끝났다고 생각되면 완료 버튼을 누르세요.
```

중요:

다음과 같이 안내하지 않는다.

```text
"오타를 반드시 수정하세요."
"정확하게 입력하세요."
"오타가 없는지 확인하세요."
```

이런 문구는 사용자의 자연스러운 행동을 바꿀 수 있다.

---

# 8. Typing Screen

예시:

```text
--------------------------------------

Sentence 12 / 40

I usually drink coffee before class.

┌──────────────────────────────┐
│                              │
│                              │
└──────────────────────────────┘

[ 완료 ]

--------------------------------------
```

## UI 원칙

- 한 화면에 target sentence 1개
- 입력창은 크게
- 오타 highlight 없음
- red underline 없음
- suggestion UI 없음
- 정확도 표시 없음
- timer 표시 없음
- progress만 표시

---

# 9. 문장 제출 방식

모바일에서는 Enter가 키보드의 Return/Done 동작과 섞일 수 있으므로,
MVP에서는 명시적인 `완료` 버튼 사용을 권장한다.

사용 흐름:

```text
문장 입력
↓
완료 버튼
↓
현재 입력 문자열 그대로 저장
↓
다음 문장
```

틀린 문장이어도 제출 가능해야 한다.

예:

```text
Target:
I like coffee.

Typed:
I like coffe

[ 완료 ]
```

앱은 오타를 알려주지 않고 그대로 저장한다.

이것이 **미수정 오타 데이터**가 된다.

---

# 10. 브라우저 기본 기능

입력창에 가능한 옵션:

```html
spellcheck="false"
autocomplete="off"
autocapitalize="off"
```

`autocorrect` 관련 동작은 브라우저/OS에 따라 다를 수 있으므로
실제 기기에서 반드시 검증한다.

실험 조건에서 기본 자동교정을 완전히 끌 수 없다면:

- participant instruction에서 iPhone 키보드 설정을 통제하거나
- session metadata에 현재 설정을 기록하거나
- 해당 session을 별도 condition으로 구분한다.

---

# 11. 핵심 Logging 이벤트

모바일 웹에서는 다음 이벤트를 우선 기록한다.

필수:

```text
beforeinput
input
selectionchange
focus
blur
click
```

가능하면 추가:

```text
pointerdown
pointerup
touchstart
touchend
compositionstart
compositionupdate
compositionend
keydown
keyup
```

주의:

`keydown`, `keyup`은 모바일에서 핵심 source로 사용하지 않는다.
있으면 raw log에 저장하되 분석의 필수 전제로 삼지 않는다.

---

# 12. beforeinput / input 로그

가장 중요한 이벤트.

가능한 필드:

```text
event_type
inputType
data

text_before
text_after

selection_before_start
selection_before_end
selection_after_start
selection_after_end

timestamp_ms
```

대표 `inputType`:

```text
insertText
deleteContentBackward
deleteContentForward
insertReplacementText
insertFromPaste
```

이를 통해 나중에:

- 문자 삽입
- 삭제
- 선택영역 교체
- 자동교정성 replacement
- paste

등을 구분할 수 있다.

---

# 13. 문자열 Snapshot

모든 주요 text mutation 이벤트에서 반드시 저장:

```text
text_before
text_after
```

예:

```text
before:
I like hellp

after:
I like hell
```

이 구조 덕분에 특정 브라우저 이벤트가 일부 누락되어도
전체 텍스트 변화 자체는 분석 가능하다.

---

# 14. Selection / Cursor

가능한 시점마다 저장:

```text
selectionStart
selectionEnd
```

특히:

- beforeinput 직전
- input 직후
- selectionchange
- click/touch 후

예:

```text
gello
^
```

사용자가 첫 글자를 선택한 뒤 `h`로 바꾸는 행동까지 복원할 수 있어야 한다.

---

# 15. Timestamp

클라이언트 고해상도 상대 시간 사용:

```js
performance.now()
```

Trial 시작 시:

```text
trial_start_perf_ms
```

각 이벤트:

```text
timestamp_from_trial_start_ms
```

형태로 저장.

서버에서는 별도로:

```text
server_received_at
```

저장.

---

# 16. Raw Event Schema

예시:

```json
{
  "event_id": "uuid",
  "participant_id": "U001",
  "session_id": "U001_D1",
  "trial_id": "U001_D1_001",
  "prompt_id": "A_001",

  "event_index": 15,
  "client_timestamp_ms": 18342.413,
  "server_received_at": "2026-11-01T04:30:00+09:00",

  "event_type": "input",
  "input_type": "deleteContentBackward",
  "data": null,

  "text_before": "I like hellp",
  "text_after": "I like hell",

  "selection_before_start": 12,
  "selection_before_end": 12,
  "selection_after_start": 11,
  "selection_after_end": 11,

  "pointer_x": null,
  "pointer_y": null,

  "key": null,
  "code": null
}
```

모든 이벤트에서 모든 필드를 채울 필요는 없다.

해당하지 않으면 null.

---

# 17. Pointer / Touch 정보

입력창 내부 터치 동작을 기록할 수 있다.

가능한 필드:

```text
pointer_x
pointer_y
pointer_type
target_element
timestamp
```

주의:

**iPhone 기본 가상 키보드 내부의 실제 터치 좌표는 모바일 웹에서 직접 수집한다고 가정하지 않는다.**

우리가 기록하는 touch/pointer는:

- 입력창 커서 이동
- 선택 영역 변경
- 완료 버튼
- 앱 UI interaction

등이다.

---

# 18. Raw vs Processed 분리

## Raw Event DB

실험 중 실제 발생한 이벤트.

절대 수정/덮어쓰기하지 않는다.

```text
beforeinput
input
selection
click
focus
blur
timestamp
text snapshot
```

---

## Processed Dataset

Raw Event를 나중에 분석해서 만든 데이터.

예:

```text
participant = U001
target_word = hello
observed_word = hellp

error_type = substitution
intended_char = o
observed_char = p

corrected_by_user = true
correction_latency_ms = 482

ignored_error = false
```

---

# 19. Database Tables

초기 DB:

```text
SQLite
```

향후 PostgreSQL 이전 가능하도록 ORM 사용.

권장:

```text
SQLAlchemy
or
SQLModel
```

---

# 20. participants

```text
participant_id      TEXT PRIMARY KEY
created_at          DATETIME
device_type         TEXT
device_model        TEXT NULL
notes               TEXT NULL
```

---

# 21. sessions

```text
session_id          TEXT PRIMARY KEY
participant_id      TEXT

condition           TEXT
prompt_set_id       TEXT

started_at          DATETIME
ended_at            DATETIME NULL

user_agent          TEXT NULL
screen_width        INTEGER NULL
screen_height       INTEGER NULL
device_pixel_ratio  REAL NULL
language            TEXT NULL

keyboard_language   TEXT NULL
autocorrect_setting TEXT NULL
```

초기 condition:

```text
BASELINE
```

향후:

```text
BASELINE
RULE
PERSONALIZED
```

---

# 22. prompts

```text
prompt_id
set_id
sentence
order_index
```

예:

```text
A_001
A
I usually drink coffee before class.
1
```

---

# 23. trials

```text
trial_id
session_id
prompt_id

started_at
submitted_at

submitted_text
duration_ms

is_completed
```

---

# 24. events

```text
event_id
trial_id

event_index
client_timestamp_ms
server_received_at

event_type
input_type
data

text_before
text_after

selection_before_start
selection_before_end
selection_after_start
selection_after_end

pointer_x
pointer_y
pointer_type

key
code
```

unique:

```text
event_id
or
(trial_id, event_index)
```

---

# 25. Event Buffer

키/텍스트 이벤트마다 서버 request를 보내지 않는다.

브라우저 메모리:

```ts
eventBuffer: TypingEvent[]
```

flush 조건:

```text
50 events
or
2 seconds
or
trial submit
or
page hidden
```

API:

```text
POST /api/events/batch
```

---

# 26. 데이터 손실 방지

권장 흐름:

```text
Event 발생
↓
local buffer
↓
batch upload
↓
server ACK
↓
성공한 event 제거
```

추후 IndexedDB 도입 가능.

MVP 최소 조건:

- trial 제출 전 flush
- flush 실패 시 다음 trial 이동 금지
- retry
- duplicate 방지

---

# 27. Page Visibility

모바일 사용자는 앱을 잠깐 벗어날 수 있다.

기록:

```text
visibilitychange
pagehide
pageshow
```

Session 중 background 진입 시점도 저장.

이유:

입력 중 앱을 벗어난 시간이 typing latency에 섞이면 안 된다.

Processed stage에서 해당 구간을 제외할 수 있어야 한다.

---

# 28. Focus / Blur

입력창:

```text
focus
blur
```

기록.

예:

```text
focus
typing
blur
20 sec
focus
typing
```

이 경우 20초를 실제 typing pause로 해석하면 안 될 수 있다.

---

# 29. Prompt Set 설계

문장 세트:

```text
Set A
Set B
Set C
```

예:

```text
Day 1 -> A
Day 2 -> B
Day 3 -> C
```

각 set은 가능한 한 비슷하게 설계:

- 문장 수
- 단어 수
- 문자 수
- 평균 단어 길이
- 알파벳 출현 빈도
- punctuation 비율
- 문장 길이

이유:

사용자마다 특정 문자를 입력할 기회가 너무 다르면
개인별 오류 비율 비교가 왜곡될 수 있다.

---

# 30. Prompt 데이터 형식

CSV:

```csv
prompt_id,set_id,order_index,sentence
A_001,A,1,"I usually drink coffee before class."
A_002,A,2,"The weather became colder this morning."
```

---

# 31. Frontend Stack

추천:

```text
React
Vite
TypeScript
```

모바일 우선 UI.

CSS는:

```text
responsive
touch-friendly
safe-area aware
```

---

# 32. Frontend 폴더 구조

```text
frontend/
├─ src/
│  ├─ api/
│  │  └─ client.ts
│  │
│  ├─ components/
│  │  ├─ ParticipantForm.tsx
│  │  ├─ InstructionPanel.tsx
│  │  ├─ MobileTypingBox.tsx
│  │  ├─ ProgressBar.tsx
│  │  └─ SubmitButton.tsx
│  │
│  ├─ hooks/
│  │  ├─ useTypingLogger.ts
│  │  ├─ useEventBuffer.ts
│  │  ├─ useSelectionLogger.ts
│  │  └─ useSession.ts
│  │
│  ├─ pages/
│  │  ├─ EntryPage.tsx
│  │  ├─ InstructionPage.tsx
│  │  ├─ ExperimentPage.tsx
│  │  └─ CompletePage.tsx
│  │
│  ├─ types/
│  │  ├─ event.ts
│  │  ├─ session.ts
│  │  └─ prompt.ts
│  │
│  └─ App.tsx
│
└─ package.json
```

---

# 33. MobileTypingBox 구현 원칙

중요:

입력창은 데이터 정확성이 최우선.

- textarea 또는 contenteditable 중 먼저 textarea 권장
- ref 기반 DOM access
- native event listener 사용 고려
- 불필요한 React rerender 최소화
- 입력 중 value 강제 rewriting 금지
- 브라우저 기본 텍스트 mutation을 최대한 그대로 허용

권장 흐름:

```text
textarea
↓
beforeinput
↓
capture before snapshot
↓
browser mutation
↓
input
↓
capture after snapshot
↓
event buffer
```

---

# 34. Controlled Input 주의

다음 방식은 피하는 것을 권장:

```text
onChange
↓
setState
↓
value={state}
```

매 입력마다 React state로 value를 강제하면:

- cursor 위치
- selection
- 모바일 IME
- autocorrection behavior

에 영향을 줄 가능성이 있다.

가능하면 DOM 입력을 중심으로 하고,
React는 화면 상태 관리만 담당.

---

# 35. Backend Stack

추천:

```text
Python
FastAPI
Pydantic
SQLAlchemy or SQLModel
SQLite
```

---

# 36. Backend 폴더 구조

```text
backend/
├─ app/
│  ├─ main.py
│  ├─ api/
│  │  ├─ participants.py
│  │  ├─ sessions.py
│  │  ├─ prompts.py
│  │  ├─ trials.py
│  │  └─ events.py
│  │
│  ├─ models/
│  ├─ schemas/
│  ├─ services/
│  └─ db/
│
├─ scripts/
│  ├─ import_prompts.py
│  └─ export_session.py
│
└─ requirements.txt
```

---

# 37. API

## Participant

```http
POST /api/participants
GET  /api/participants/{participant_id}
```

## Session

```http
POST /api/sessions
GET  /api/sessions/{session_id}
POST /api/sessions/{session_id}/complete
```

## Prompt

```http
GET /api/prompts/set/{set_id}
```

## Trial

```http
POST /api/trials/start
POST /api/trials/{trial_id}/submit
```

## Events

```http
POST /api/events/batch
```

---

# 38. Event Batch Example

```json
{
  "trial_id": "U001_D1_001",
  "events": [
    {
      "event_index": 0,
      "client_timestamp_ms": 100.2,
      "event_type": "beforeinput",
      "input_type": "insertText",
      "data": "h",
      "text_before": "",
      "selection_before_start": 0,
      "selection_before_end": 0
    },
    {
      "event_index": 1,
      "client_timestamp_ms": 103.7,
      "event_type": "input",
      "input_type": "insertText",
      "data": "h",
      "text_after": "h",
      "selection_after_start": 1,
      "selection_after_end": 1
    }
  ]
}
```

---

# 39. Offline Analysis 구조

```text
analysis/
├─ 01_validate_logs.py
├─ 02_replay_trials.py
├─ 03_reconstruct_text_history.py
├─ 04_align_target_and_input.py
├─ 05_extract_typo_events.py
├─ 06_extract_correction_behavior.py
├─ 07_build_user_history.py
└─ 08_build_ml_dataset.py
```

---

# 40. Replay / Reconstruction

Raw log에서 다음 sequence를 복원할 수 있어야 한다.

예:

```text
t
th
ths
thsn
thsnk
thsn
ths
tha
than
thank
```

또는:

```text
gello
→ cursor / selection change
→ hello
```

최종적으로:

```text
replayed_final_text == submitted_text
```

가 되어야 한다.

---

# 41. 스마트폰에서 중요한 Feature 후보

Feature는 앱에서 바로 계산하지 않는다.

Raw data에서 나중에 계산.

---

## 41.1 Typo Feature

```text
error_type
edit_distance
normalized_edit_distance
error_position
word_length
```

---

## 41.2 Typing Dynamics

```text
mean_input_interval
median_input_interval
recent_input_speed
pause_before_error
pause_after_error
word_input_duration
sentence_input_duration
```

---

## 41.3 Correction Behavior

```text
corrected_by_user
correction_latency
num_delete_operations
cursor_move_count
selection_replace_count
word_retyped
error_ignored
```

---

## 41.4 Personal History

```text
substitution_rate
deletion_rate
insertion_rate
transposition_rate

same_error_count
same_error_rate

manual_correction_rate
ignored_typo_rate
average_correction_latency
```

---

# 42. 핵심 연구 데이터 예시

예:

```text
Target word:
thank

Observed process:
t
th
ths
thsn
thsnk
...
```

이후 사용자가:

## Case A

```text
delete
delete
tha
than
thank
```

이면:

```text
error_detected_by_user = true
manual_correction = true
```

---

## Case B

그대로 space/다음 단어 진행:

```text
thsnk you
```

이면:

```text
error_ignored = true
manual_correction = false
```

이 차이가 향후 “자동교정 개입 여부” 연구에서 매우 중요하다.

---

# 43. 향후 자동교정 실험 확장

MVP에서는 구현하지 않는다.

향후:

```text
현재 입력
↓
rule-based spell checker
↓
candidate 생성
↓
ML
↓
KEEP / SUGGEST / AUTOCORRECT
```

---

# 44. Intervention Log

향후 table:

```text
intervention_id
trial_id
timestamp_ms

observed_word
candidate_word

model_name
model_score

action
```

action:

```text
KEEP
SUGGEST
AUTOCORRECT
```

사용자 반응:

```text
accepted
ignored
undone
manually_recorrected
```

---

# 45. 자동교정 Undo 데이터

향후 자동교정이 적용된 뒤 사용자가 다시 원래 표현으로 돌리면 매우 중요한 signal.

저장:

```text
autocorrect_applied = true
autocorrect_undone = true
undo_latency_ms
```

이 데이터는:

> 이 사용자가 이 상황의 자동개입을 원하지 않았을 가능성

을 나타내는 학습 신호로 활용 가능하다.

---

# 46. Experiment Condition

Session:

```text
condition
```

초기:

```text
BASELINE
```

향후:

```text
BASELINE
RULE
PERSONALIZED
```

## BASELINE

아무 개입 없음.

## RULE

기존 규칙 기반 자동교정.

## PERSONALIZED

개인화 ML 기반 개입.

---

# 47. iPhone 기본 키보드 사용 시 한계

초기 모바일 웹 방식에서는 다음을 직접 알 수 없을 수 있다.

```text
가상 키보드의 실제 터치 좌표
어느 키의 어느 부분을 눌렀는지
정확한 key hold duration
OS 내부 후보 생성 점수
```

따라서 MVP 연구는 다음에 초점을 둔다.

```text
실제 텍스트 변화
입력 속도
삭제
수정
커서 이동
최종 제출
오타를 스스로 수정했는지
오타를 그냥 넘어갔는지
```

---

# 48. 커스텀 스마트폰 키보드 확장

향후 정말 필요하면 별도 단계에서 고려.

가능한 방향:

```text
A. 모바일 웹 + 직접 만든 화면 QWERTY
B. iOS Native App
C. iOS Custom Keyboard Extension
```

이 경우 추가 수집 가능:

```text
key tap coordinate
touch offset from key center
touch duration
swipe
exact keyboard layout interaction
```

하지만 초기 프로젝트에서는 구현 복잡도가 높으므로 보류.

---

# 49. Privacy

반드시 지킨다.

- 실명 수집하지 않음
- 학번 수집하지 않는 것을 권장
- Participant ID만 사용
- 실제 메시지 입력 수집 금지
- 비밀번호 입력 금지
- 제시 문장만 입력
- 앱 화면의 입력창에서만 로그 수집
- 다른 앱/웹사이트 입력 수집 금지
- global keylogger 구현 금지

---

# 50. MVP 개발 순서

## Phase 1 — Mobile UI

- Participant 화면
- Instruction
- Typing screen
- 완료 버튼
- Next prompt

---

## Phase 2 — Text Mutation Logger

먼저:

```text
beforeinput
input
text_before
text_after
selection
timestamp
```

기록.

---

## Phase 3 — DB

- Participant
- Session
- Prompt
- Trial
- Event

---

## Phase 4 — Batch Upload

- local buffer
- batch POST
- retry
- flush

---

## Phase 5 — Replay

Raw events를 시간 순서로 표시하고
문자열 변화 확인.

---

## Phase 6 — Prompt Sets

A/B/C CSV import.

---

## Phase 7 — Export

session raw data CSV/JSON export.

---

## Phase 8 — Pilot

실제 iPhone Safari에서 3~5명 테스트.

---

# 51. MVP Acceptance Criteria

## UI

- [ ] iPhone 화면에서 정상 표시
- [ ] Participant ID 입력
- [ ] Session 생성
- [ ] Prompt 표시
- [ ] 영어 기본 키보드로 자연스럽게 입력
- [ ] 완료 버튼 제출
- [ ] 다음 문장 이동
- [ ] 마지막에 session 종료

## Logging

- [ ] beforeinput 기록
- [ ] input 기록
- [ ] text_before 기록
- [ ] text_after 기록
- [ ] timestamp 기록
- [ ] selection 기록
- [ ] focus/blur 기록
- [ ] click/pointer 기록
- [ ] final submitted text 기록

## Reliability

- [ ] event order 유지
- [ ] trial submit 전 flush
- [ ] 중복 event 방지
- [ ] page background 상태 기록
- [ ] final reconstruction과 submitted_text 비교 가능

---

# 52. 테스트 Case

## Test 1 — 정상 입력

```text
hello
```

---

## Test 2 — 오타 후 삭제

```text
hellp
delete backward
o
```

최종:

```text
hello
```

---

## Test 3 — 중간 수정

```text
helo
```

커서 이동 후 `l` 삽입.

최종:

```text
hello
```

---

## Test 4 — 첫 글자 교체

```text
gello
```

첫 글자 선택/이동 후 `h`.

최종:

```text
hello
```

---

## Test 5 — 오타 그대로 제출

```text
thsnk
```

완료.

최종:

```text
thsnk
```

이 데이터가 반드시 그대로 저장되어야 한다.

---

## Test 6 — 앱 background

입력 중 홈 화면/다른 앱 이동 후 복귀.

visibility/focus 변화가 기록되어야 한다.

---

# 53. Repository Structure

```text
smartphone-typing-ml/
│
├─ frontend/
│  ├─ src/
│  └─ package.json
│
├─ backend/
│  ├─ app/
│  ├─ scripts/
│  └─ requirements.txt
│
├─ analysis/
│  ├─ 01_validate_logs.py
│  ├─ 02_replay_trials.py
│  ├─ 03_reconstruct_text_history.py
│  ├─ 04_align_target_and_input.py
│  ├─ 05_extract_typo_events.py
│  ├─ 06_extract_correction_behavior.py
│  ├─ 07_build_user_history.py
│  └─ 08_build_ml_dataset.py
│
├─ data/
│  ├─ prompts/
│  │  ├─ set_A.csv
│  │  ├─ set_B.csv
│  │  └─ set_C.csv
│  └─ exports/
│
├─ tests/
│  ├─ frontend/
│  ├─ backend/
│  └─ replay/
│
├─ docs/
│  └─ experiment_protocol.md
│
├─ README.md
└─ .gitignore
```

---

# 54. Codex 구현 우선순위

Codex는 한 번에 모든 기능을 만들지 않는다.

순서:

```text
1. Repository scaffold
2. Mobile-first frontend
3. Typing flow
4. beforeinput/input logging
5. text snapshot / selection logging
6. FastAPI
7. SQLite
8. Event batch upload
9. Prompt loader
10. Replay / export
11. iPhone Safari real-device test
```

아직 하지 않는다:

```text
ML
Autocorrect
Suggestion
Personalized inference
Custom keyboard
Korean typing
```

---

# 55. Sprint 1 요청

첫 Sprint에서는 다음만 구현.

```text
- React + Vite + TypeScript
- mobile-first UI
- FastAPI backend
- SQLite DB
- Participant / Session / Prompt / Trial / Event model
- Participant Entry
- Instructions
- Typing screen
- Prompt CSV loader
- 완료 버튼 제출
- beforeinput logger
- input logger
- text_before / text_after
- selection logging
- event buffer
- POST /api/events/batch
- Raw Event 저장
- basic replay/export script
```

---

# 56. Sprint 1 완료 후 실제 iPhone 테스트

실제 iPhone Safari에서 다음 수행:

```text
Target:
hello

Action:
h
e
l
l
p
delete
o
완료
```

확인:

```text
Raw Event DB
↓
Replay
↓
hello
```

두 번째:

```text
Target:
hello

Action:
gello
→ cursor/selection 수정
→ hello
→ 완료
```

복원되는지 확인.

세 번째:

```text
Target:
thank

Action:
thsnk
→ 수정하지 않음
→ 완료
```

`thsnk`가 그대로 저장되는지 확인.

---

# 57. 최종 핵심

이 앱의 성공 기준은 예쁜 UI가 아니다.

가장 중요한 것은:

> **사용자가 스마트폰에서 어떤 문자열을 어떤 시간 순서로 만들고, 언제 삭제하고, 언제 수정하고, 언제 그냥 넘어갔는지를 최대한 정확하게 재구성할 수 있는 것**

이다.

연구 주제가 이후 바뀌더라도:

```text
Raw Typing Behavior
```

만 제대로 확보되면 대부분의 ML 방향으로 확장할 수 있다.

따라서 초기 구현에서는 반드시:

```text
Raw data fidelity > UI complexity > ML implementation
```

순서로 우선순위를 둔다.
