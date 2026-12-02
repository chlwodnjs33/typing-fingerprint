# 타이핑 지문 분석 파이프라인 (추가 분석)

> 마일스톤 계획(5문장 묶음, 특징 12개, A/B/C/D, LR/SVM/RF)에 따른 **본 실험 분석은 [study.md](study.md)** 입니다. 이 문서는 문장별 학습과 점수 결합, 91개 확장 특징, 고정 텍스트 모델, EER을 다루는 추가 분석입니다.

수집한 원본 이벤트를 키 입력 단위로 복원하고, 사람 식별(identification)과 본인 인증(verification) 성능을 날짜·기기 조건별로 계산합니다. DB와 export는 읽기만 하고 수정하지 않습니다.

```powershell
.\.venv\Scripts\python.exe -m pip install -r analysis/requirements.txt   # 처음 한 번 (numpy, scikit-learn)

.\.venv\Scripts\python.exe analysis/evaluate.py --db data/typing.db --describe          # 세션별 수집 현황
.\.venv\Scripts\python.exe analysis/evaluate.py --db data/typing.db                     # within_session + dev
.\.venv\Scripts\python.exe analysis/evaluate.py --db data/typing.db --final --out data/analysis/final.json   # Day 3 최종 (한 번만)
.\.venv\Scripts\python.exe analysis/evaluate.py --db data/typing.db --dump-features data/analysis/features.csv
.\.venv\Scripts\python.exe analysis/evaluate.py --exports data/exports                  # JSON export 폴더
.\.venv\Scripts\python.exe analysis/evaluate.py --synthetic 20 --final                  # 가상 데이터 점검
```

옵션: `--ks 1,3,6,12`(판정당 문장 수), `--models speed_only,manhattan,logreg,rf,fixed_text,combined`, `--protocol within_session|dev|cross_day|cross_device`, `--train-days 1`, `--test-day 2`, `--bootstrap 1000`(0이면 신뢰구간 생략), `--include-legacy`(v1 세션 포함, `Day N` 라벨로 날짜 추정).

## 신호 선택: 실제 iPhone 데이터로 확인한 사항

| 신호 | 사용 | 근거 |
| --- | --- | --- |
| 키 간격 (input→input) | ✅ | iOS·Android 모두 `input` 이벤트 발생. iPhone 실측 중앙값 240ms, 10~90% 구간 134~626ms |
| 키 유지 시간 (keydown→keyup) | ❌ | iOS Safari가 손을 뗄 때 두 이벤트를 연달아 발생시킴. 실측 13~24ms로 거의 일정해 개인 정보가 없음 |
| Shift→대문자 지연 | ✅ | keydown `Shift`가 기록됨. 실측 약 180ms |
| 키보드 위 터치 좌표·압력 | ❌ | 웹에서 OS 키보드의 터치는 관측할 수 없음 |
| viewport·기기 정보 | ❌ | 사람이 아니라 기기를 식별하므로 프로토콜에 따라 제외 |

키 입력은 inputType이나 keydown 대신 **이벤트 전후 문자열의 차이**로 복원합니다. 그래서 iOS 단일 입력, Android 조합(composition) 갱신, 자동교정 치환을 같은 방식으로 처리합니다. 서로 다른 clock segment(새로고침 등) 사이의 간격과 3초를 넘는 간격은 리듬 계산에서 제외합니다.

## Feature (문장당 91개)

- **리듬:** 키 간격의 중앙값, 로그 평균·표준편차, 10/25/75/90% 분위수, 초당 글자 수
- **단어 경계:** 단어 안 간격, 스페이스 앞 간격, 스페이스 뒤 간격, 경계/단어 안 비율, 1초 이상 멈춤 비율
- **글자 쌍(digraph):** 학습 문장에서 가장 많이 나온 글자 쌍 30개의 간격 중앙값 (`th`, `he`, `in` …)
- **수정 습관:** 삭제 비율, 연속 삭제 길이, 삭제 직전·직후 간격, 치환(자동교정·예측) 비율, 남은 오타 비율 (제시 문장 대비 편집 거리)
- **기타:** Shift 지연, 입력창 터치에서 첫 글자까지 걸린 시간
- **상대값 (`rel_*`, 40개):** 위의 시간 feature를 그 문장 자체의 키 간격 중앙값으로 나눈 값
  - 절대 속도는 날짜와 폰에 따라 변합니다. P003 한 세션 안에서도 공통 블록은 238ms, 날짜별 블록은 266ms였고, 공통 문장은 반복할수록 익숙해집니다.
  - 리듬의 "모양"은 덜 변할 것이라는 가정입니다.

빠진 값(그 문장에 없는 글자 쌍 등)은 학습 데이터의 중앙값으로 채웁니다. 문장 하나에서는 글자 쌍 feature의 약 63%가 빈 값입니다(P003 실측). 고정 텍스트 모델을 따로 둔 이유입니다.

## 고정 텍스트 (공통 문장)

공통 12문장은 모든 참가자가 매일 똑같이 칩니다.
- 이 문장들은 **글자 위치별 키 간격 벡터**로도 표현합니다. 예: "The train…"의 1번째→2번째 글자 간격, 2번째→3번째 간격 …
- 제출 문장을 만든 키 입력의 시각을 추적해 제시 문장 위치에 맞춥니다. 오타로 어긋난 위치는 `difflib`으로 정렬하고, 맞지 않는 위치는 비웁니다. P003은 공통 12문장에서 위치의 100%가 정렬됐습니다.
- 벡터는 로그 간격에서 문장 평균을 뺀 값입니다(속도 대신 리듬 모양).
- 사람×문장별로 평균과 퍼짐을 저장하고 scaled Manhattan 거리로 비교합니다.
- 같은 문장이 학습 데이터에 있어야 하므로 `dev`, `cross_day`, `cross_device`에서만 작동합니다. `within_session`에서는 적용할 수 없습니다.

## 평가 프로토콜

| 이름 | 학습 | 평가 | 의미 |
| --- | --- | --- | --- |
| `within_session` | 각 세션의 짝수 번째 문장 | 같은 세션의 홀수 번째 문장 | 같은 날·같은 자리라 낙관적인 상한. Day 1 파일럿만으로 계산 가능 |
| `dev` | 본인 폰 Day 1 | 본인 폰 Day 2 | **개발용.** feature·모델 선택은 이 결과로만 합니다 |
| `cross_day` | 본인 폰 Day 1, 2 | 본인 폰 Day 3 | **최종 본 결과.** `--final`일 때만 실행 |
| `cross_device` | 본인 폰 Day 1, 2 | Day 3 다른 폰 | 2026-12-02에 다른 폰 회차를 수집에서 빼서 쓰지 않음 (데이터가 없으면 자동으로 건너뜀) |

**Day 3 규칙:** 방법을 `dev`로 확정한 뒤 `--final`로 한 번만 실행합니다. Day 3 결과를 보고 feature나 모델을 바꾸면 보고 수치가 부풀려집니다. 원래 프로토콜의 "Day 2 = 모델 선택·기준 조정"과도 맞습니다.

연습 문장은 제외하고, 완료된 문장만 씁니다. 학습·평가 양쪽에 데이터가 있는 참가자만 포함하며, 2명 미만이면 건너뜁니다.

**학습은 문장 하나 단위로 하고, 평가할 때 한 세션의 연속된 문장 k개 점수를 평균내서 판정합니다.** k=12면 "문장 12개를 보고 누구인지 판단"한다는 뜻입니다.

| 모델 | 설명 |
| --- | --- |
| `speed_only` | 키 간격 중앙값 하나만 사용하는 베이스라인. 이 모델보다 나아야 "속도 말고도 개인 고유 리듬이 있다"고 말할 수 있음 |
| `manhattan` | 사람별 평균과 퍼짐을 저장하고 scaled Manhattan 거리로 비교 (Killourhy & Maxion 방식) |
| `logreg` | 표준화 후 다항 로지스틱 회귀 |
| `rf` | 랜덤 포레스트 300개 트리 |
| `fixed_text` | 공통 문장의 글자 위치별 리듬 비교. 날짜별 문장은 판정하지 않음 |
| `combined` | `logreg`와 `fixed_text` 점수를 표준화해 평균. 공통 문장에는 둘 다, 날짜별 문장에는 `logreg`만 사용 |

지표:
- **top-1 / top-3:** N명 중 정답이 1등 또는 3등 안에 든 비율. 찍기 수준은 1/N
- **EER:** 본인 인증에서 오수락률과 오거부율이 같아지는 지점
- **95% 신뢰구간:** 참가자를 복원추출하는 bootstrap(1000회). 문장 단위가 아니라 사람 단위로 뽑기 때문에, 사람 수가 적을 때의 불확실성이 그대로 드러납니다. 참가자 3명 이상일 때만 계산합니다.

EER은 **closed-set** 기준입니다. 사칭 시도를 등록된 다른 참가자의 데이터로 만들기 때문에, 처음 보는 사람이 사칭하는 상황보다 낙관적일 수 있습니다.

## 가상 데이터 (`--synthetic`)

[analysis/synthetic.py](../analysis/synthetic.py)는 사람별 속도, 글자 쌍 리듬, 오타율 등을 가진 가상 참가자의 v2 형식 이벤트를 만듭니다. **파이프라인 점검 전용이며, 여기서 나온 숫자는 실제 성능과 무관합니다.**
- `--separability 0`(개인차 없음)이면 찍기 수준(top-1 ≈ 1/N, EER ≈ 50%)이 나와야 합니다. 정답 누수가 없다는 확인입니다.
- 개인차를 주면 성능이 올라가야 합니다.
- `tests/analysis/test_pipeline.py`가 이 두 조건을 검사합니다.

## 선행연구 비교 기준

| 연구 | 조건 | 결과 |
| --- | --- | --- |
| Killourhy & Maxion (DSN 2009) | 데스크톱, 고정 비밀번호, 51명, 유지 시간 + 키 간격 | 상위 detector EER 9.6~10.2% |
| TypeNet (Acien et al.) | Aalto 대규모 모바일 데이터, 50타 시퀀스, 등록 5개 | 터치스크린 EER 9.2% (물리 키보드 2.2%) |
| TypeFormer (BiDA Lab) | 같은 Aalto 모바일 데이터, 50타, 등록 5개 | EER 3.25% |

이 프로젝트는 유지 시간을 쓸 수 없고 참가자 수가 적습니다. 대신 고정 문장이고, 판정당 문장을 여러 개 묶을 수 있습니다. 선행연구는 수천~수만 명 규모이므로 수치를 직접 비교하기보다는 수준을 가늠하는 기준으로만 사용합니다.

## 아직 하지 않은 것

- 실제 다인원 데이터로 평가하지 않았습니다. 현재 DB의 실기기 세션은 1명입니다.
- feature 중요도, 입력 방식(한 손/두 엄지)별 층화 분석, open-set 인증은 아직 없습니다.
- 가상 데이터에서는 `fixed_text`가 `logreg`보다 약하게 나옵니다. 가상 데이터는 글자 쌍 효과만 넣고 위치별 효과를 넣지 않아서이며, 실제 데이터에서 어느 쪽이 나은지는 `dev` 결과로 판단합니다.
- 동작 센서(가속도·자이로)는 수집하지 않습니다 (`sensors: []`).
