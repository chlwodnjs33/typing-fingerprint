# 발표 대본 연습용 (12/9, 8분)

슬라이드 노트의 영어 대본과 한국어 해석입니다. 발표에서는 **영어만** 읽습니다.
한국어는 뜻을 이해하고 외우기 위한 것입니다.

- 전체 786단어입니다. 분당 약 100단어로 읽으면 7분 40초 안팎이라 8분 안에 들어갑니다. 너무 느리게 읽지 않도록 연습하세요.
- 괄호 안 시간은 장별 목표입니다. 합계는 7분 40초입니다.
- **굵은 글씨**는 힘주어 읽을 단어입니다.
- 숫자는 모두 최종 결과입니다(12/7 23:29 최종 평가 1회, 3일차 7명). 영어 문장은 슬라이드 노트와 똑같습니다.
- 3명이 나눈다면 1–4장(232단어, 약 2분 15초), 5–9장(266단어, 약 2분 30초), 10–14장(288단어, 약 2분 55초)이 비슷한 분량입니다.
  1–4장은 문제와 데이터 수집, 5–9장은 전처리와 방법, 10–14장은 결과입니다.

**읽는 법**

| 표기 | 읽기 |
|---|---|
| x9, x10, x11, x12 | "ex nine", "ex ten", "ex eleven", "ex twelve" |
| x9 to x12 | "ex nine to ex twelve" |
| RQ1 | "R-Q one" |
| 0.43 / 0.04 | "point four three" / "point oh four" |
| 1.3 seconds / 1.9 seconds | "one point three seconds" / "one point nine seconds" |
| 229,000 | "two hundred twenty-nine thousand" |
| 3% | "three percent" |
| SVM | "S-V-M" |
| +21 points | "plus twenty-one points" |
| −14 to +57 | "minus fourteen to plus fifty-seven" |
| 12 of 14 | "twelve of fourteen" |
| top-1 | "top one" |

---

## 1. Typing Fingerprints (20초)

> Hi, we are Seojun, Sihyun and Jaewon. Can your phone tell **it's you** just from **how you type**? We test this among people the model **already knows**; one day, it could help a phone notice **someone else** using it.

안녕하세요, 서준, 시현, 재원입니다. 휴대폰이 타이핑하는 방식만 보고 당신인지 알아볼 수 있을까요? 우리는 모델이 이미 아는 사람들 중에서 이것을 시험합니다. 언젠가는 다른 사람이 내 폰을 쓸 때 알아채는 데 도움이 될 수 있습니다.

## 2. Same speed, different rhythm (40초)

> The same sentence, typed by Typist A on three days and by Typist B once. Both take about **a quarter of a second** per key, so **speed** cannot tell them apart. Each bar is the pause before one letter. Matched with the first row, where 1 means identical: Typist A on day 2, **0.43**; Typist B, only **0.04**. That repeating pattern is the **fingerprint**.

같은 문장을 타이피스트 A가 사흘 동안, B가 한 번 쳤습니다. 둘 다 키 하나에 약 0.25초가 걸려서 속도로는 구별할 수 없습니다. 막대 하나는 글자 하나 앞의 멈춤입니다. 첫 줄과의 일치도(1이면 똑같음)는 A의 2일차가 0.43, B는 0.04뿐입니다. 이렇게 반복되는 패턴이 "지문"입니다.

(화면: A 1·2·3일차와 B 1일차 4줄. 오른쪽 숫자 r = 0.43, 0.24, 0.04. A 3일차 0.24는 대본에서 말하지 않지만, 질문이 나오면 "날마다 흔들리지만 B보다 높다"고 답합니다.)

## 3. Phones hide half the signal (35초)

> Prior work uses how long keys are **held**, or where the finger **lands**. A phone browser gives **only the gaps** between keys. So we add a **second signal**: typos, and how people **fix** them. Our research questions: one, are typos and corrections **alone** personal? Two, our **main comparison**: do they **add to rhythm**? Three: does it hold on **another day**?

기존 연구는 키를 얼마나 오래 누르는지, 손가락이 어디에 닿는지를 씁니다. 휴대폰 브라우저는 키 사이 간격만 알려줍니다. 그래서 두 번째 신호를 더합니다. 오타와, 사람들이 그것을 고치는 방식입니다. 연구 질문은 셋입니다. 하나, 오타와 수정만으로 사람을 알아볼 수 있나? 둘(주 비교), 리듬에 더하면 나아지나? 셋, 다른 날에도 통하나?

## 4. Every keystroke, on their own phone (40초)

> Instead of a public dataset, we built **our own web app**. People copy sentences on **their own phone**, and every change to the text box is logged **in milliseconds**. They return on **three days**, at least **24 hours** apart: **common** sentences every day, **new** ones for testing. **23** people joined, about **229,000** raw events; **17** finished Day 1, **10** Day 2, and **7** all three days, with **autocorrect off**.

공개 데이터셋 대신 웹앱을 직접 만들었습니다. 참가자는 자기 휴대폰으로 문장을 따라 치고, 입력창의 모든 변화가 밀리초 단위로 기록됩니다. 최소 24시간 간격으로 사흘 참여하며, 공통 문장은 매일 같고 평가용 새 문장은 날마다 다릅니다. 23명이 참여했고 원본 이벤트는 약 22만 9천 건입니다. 1일차 17명, 2일차 10명, 사흘 모두 7명이 끝냈고, 자동 수정은 끈 상태였습니다.

(화면: 23명 참여, 세션 40, 문장 869, 원본 이벤트 229,461. 한 세션 26문장 = 연습 2 + 공통 12 + 새 문장 12.)

## 5. From 229,461 raw events to clean samples (35초)

> Raw events cannot go **straight into a model**. Phone keyboards do not report keys reliably, so we **rebuild each keystroke** from the text changes. Empty, non-phone and incomplete sessions are **dropped**, leaving **34**. Typos **left in** are found by **aligning** the text with the target; **fixed** typos, at the moment the text **stops matching** what the person finally submitted. **Five sentences** make one sample.

원본 이벤트는 바로 모델에 넣을 수 없습니다. 휴대폰 키보드는 키 입력을 제대로 알려주지 않아서, 입력창 글자의 변화로 키 입력을 하나하나 복원합니다. 빈 세션, 휴대폰이 아닌 세션, 유효 문장이 모자란 세션을 빼면 34개가 남습니다. 남긴 오타는 제출 문장을 예시 문장과 맞춰 보며(편집 거리) 찾고, 고친 오타는 입력 중 글자가 최종 제출 문장과 어긋나는 순간으로 찾습니다. 5문장이 표본 하나가 됩니다.

(화면: 원본 이벤트 229,461 → 키 입력 38,065 → 남은 세션 34/40(빈 세션 3, 휴대폰 아님 2, 미완료 1; 816문장) → 찾은 오타 1,446(고친 것 1,186, 남긴 것 260) → 5문장 표본. 아래는 오타 찾는 예시. "incomplete"는 유효 문장이 24개 중 20개 미만인 세션입니다.)

## 6. 12 features, compared in five sets (25초)

> Each sample is described by **12 numbers**: four for rhythm, four for errors and deleting, and four, **the new part**, for correction. Comparing **all twelve** with **rhythm alone** answers **RQ2**; errors and correction alone, set **B**, answer **RQ1**.

표본 하나를 숫자 12개로 표현합니다. 리듬 4개, 오류와 삭제 4개, 그리고 새로 넣은 수정 과정 4개입니다. 12개 전체와 리듬만을 비교하면 RQ2에, 오류와 수정만 쓴 B 세트는 RQ1에 답합니다.

(화면 아래 세트 5개: S 속도만 x1, A 리듬 x1–x4, B 오류+수정 x5–x12, D 리듬+오류 x1–x8, C 전체 x1–x12. D는 C와 비교해 "수정 과정 x9–x12만 더한 효과"를 보는 보조 세트입니다.)

## 7. One typo, three numbers (25초)

> One real typo. The target is '**usually**'; the person types the letter **A** instead of **U**, then **two more letters**: that is **x10**. The first backspace comes **1.3 seconds** later: **x9**. After **1.9 seconds** the wrong letters are gone: **x11**.

실제 오타 하나입니다. 목표 단어는 "usually"인데, U 대신 A를 치고 두 글자를 더 쳤습니다. 이게 x10입니다. 첫 백스페이스는 1.3초 뒤에 나옵니다. 이게 x9입니다. 1.9초 뒤에 틀린 글자가 모두 지워집니다. 이게 x11입니다.

## 8. Five sentences in, a ranked list of people out (30초)

> A **classifier** learns each person's pattern from **labelled samples**, then names who typed a **new one**. Our data is **small and numeric**, so classic course models suit it better than **deep learning**: a **linear** model, a **kernel SVM** and two **tree ensembles**, **22 settings**. About **3%** of samples have **no fixed typo**; we fill in the **training median** and add a **flag**.

분류기는 이름표가 붙은 표본에서 사람마다의 패턴을 배우고, 새 표본을 누가 쳤는지 맞힙니다. 데이터가 작고 숫자 특징으로 되어 있어서, 딥러닝보다 수업에서 배운 고전 모델이 더 알맞습니다. 선형 모델, 커널 SVM, 트리 앙상블 두 가지를 하이퍼파라미터 설정 22가지로 시험합니다. 표본의 약 3%는 고친 오타가 하나도 없어서, 학습 데이터의 중앙값으로 채우고 "없음" 표시를 붙입니다.

(화면 부제: 데이터가 작은 숫자 표라서 딥러닝 대신 수업 모델을 씀. 아래 카드: 로지스틱 회귀 C 3개, RBF SVM C 3개 × gamma 4개 = 12, 랜덤 포레스트 깊이 3개, 그래디언트 부스팅 학습률 2개 × 깊이 2개 = 4. 합계 22. 정확한 비율은 2.9%입니다.)

## 9. Choose on Day 2, test once on Day 3 (35초)

> How do we choose **without peeking**? We train every setting on **Day 1**, and **Day 2**, our **validation** day, picks the best by top-1 accuracy: the right person **ranked first**. Only that choice is retrained on Days 1 and 2 and tested **once** on **Day 3**, the **held-out test**. Each prediction averages **ten models** trained on different **random groupings** of the sentences.

평가 데이터를 엿보지 않고 어떻게 고를까요? 모든 설정을 1일차로 학습하고, 검증일인 2일차의 top-1 정확도(맞는 사람을 1등으로 고른 비율)가 가장 높은 것을 고릅니다. 고른 설정만 1·2일차로 다시 학습해서, 따로 떼어 둔 평가일인 3일차에 한 번만 평가합니다. 예측 하나는 문장을 무작위로 다르게 묶어 학습한 모델 10개의 평균입니다.

(화면 위 부제: 모든 규칙은 3일차를 열기 전에 적어 두었고, 3일차는 한 번만 썼습니다. 아래 카드 4개: Top-1, 95% 구간(사람을 다시 뽑는 부트스트랩), 찍기 수준 1/N, 무작위 묶음 10번 평균.)

## 10. Who typed it? (45초)

> The **main result**, on **Day 3**: a new day and new sentences. All 12 features pick the right person **86%** of the time, **12 of 14** test samples, out of **7** people; random guessing, **14%**. Speed alone: **29%**, and its range reaches down to **chance**, so we **cannot rule out luck** there. For **RQ1**, typos and corrections alone reach **57%**, **clearly above chance**.

핵심 결과입니다. 3일차, 즉 다른 날 처음 보는 문장입니다. 특징 12개 전체가 7명 중 맞는 사람을 86%의 경우 골랐습니다. 평가 표본 14개 중 12개입니다. 찍기는 14%입니다. 속도만 쓰면 29%이고, 범위가 찍기 수준까지 내려가서 운이라고 배제할 수 없습니다. RQ1: 오타와 수정 특징만으로 57%이고, 찍기보다 확실히 높습니다.

(화면: 왼쪽 큰 숫자 86%, "12 of 14 test samples, 95% interval 64–100%", 아래 14%. 오른쪽 막대 이름 아래에 2일차에 고른 모델과 95% 구간: 속도 S·RBF SVM 29% (0–57), 리듬 A·로지스틱 회귀 64% (36–86), 오타+수정 B·그래디언트 부스팅 57% (36–79), 12개 전체 C·랜덤 포레스트 86% (64–100), 찍기 14%. 57%는 14개 중 8개, 64%는 9개를 맞힌 것입니다.)

## 11. Does correction behavior help? (45초)

> **RQ2**: what do typos and corrections **add to rhythm**? **Plus 21 points**. But the 95% interval runs from **−14 to +57**, so it **includes zero**: **positive, not confirmed**. Adding only the correction episodes, x9 to x12, adds **nothing here**. On the right, we **shuffle** one feature at a time: **x4**, the pause before a new word, matters **most**; the correction features x9 to x11 **barely matter**.

RQ2: 오타와 수정 특징이 리듬에 무엇을 더할까요? +21%p입니다. 하지만 95% 구간이 −14에서 +57까지라 0을 포함합니다. 플러스지만 확정은 아닙니다. 수정 과정 x9~x12만 더하면 이번 실험에서는 더해지는 것이 없습니다. 오른쪽은 특징을 하나씩 섞어 본 결과입니다. x4(단어 시작 전 멈춤)가 가장 중요하고, 수정 특징 x9~x11은 거의 영향이 없습니다(x10은 시간이 아니라 글자 수).

(화면 왼쪽: C − A +21, 구간 −14~+57이 점선 0을 걸침(랜덤 포레스트 vs 로지스틱 회귀). 그 아래 C − D 0(랜덤 포레스트 vs 그래디언트 부스팅). 아래 줄: 같은 모델끼리 비교하면 로지스틱 회귀 0, RBF SVM +14, 랜덤 포레스트 +21*, 그래디언트 부스팅 +21*(* 구간이 0보다 위). 오른쪽: 특징을 섞었을 때 3일차 정확도가 떨어지는 정도. x4 약 34%p, x1 약 10%p. 0보다 아래 막대는 "도움 없음"이고 잡음 범위입니다.)

참고: 주 비교는 "2일차에 각각 고른 모델끼리"(C는 RF, A는 LR)라서 모델 차이까지 섞여 구간이 넓습니다. 같은 모델끼리 비교한 결과는 보조 결과로만 말합니다. 질문이 나오면 [QA.md](QA.md) 7번으로 답합니다.

## 12. Does it hold up on another day? (35초)

> **RQ3**: does it **last**? Same day **79%**, Next day **75%**, Two days later **86%**, all **far above chance**, the light bars. This is **not a fair race**: each test has **different people**, and the Day 3 model learns from **two days**. Trained on **Day 1 only**, Day 3 gives **64%**. So it **still works** on a later day; **two training days** seem to help.

RQ3: 오래 갈까요? 같은 날 79%, 다음 날 75%, 이틀 뒤 86%로 모두 찍기(옅은 막대)보다 훨씬 높습니다. 공정한 비교는 아닙니다. 테스트마다 사람이 다르고, 3일차 모델은 이틀치로 배웁니다. 1일차로만 학습하면 3일차는 64%입니다. 그러니 다른 날에도 여전히 통하고, 이틀치로 학습한 것이 도움이 된 것으로 보입니다.

(화면 오른쪽: 각 막대가 무엇으로 학습하고 무엇으로 평가했는지. 같은 날 = Day 1 공통 문장 학습, Day 1 새 문장 평가, 기본 설정. 다음 날 = 설정을 고른 날이라 낙관적. 그룹마다 인원이 달라 찍기 수준도 다릅니다: 17명 6%, 10명 10%, 7명 14%. 리듬 A는 62% / 75% / 64%. 맨 아래: "All 12, Day 1 training only: 64% on Day 3 (95%: 36–86%)", 미리 정해 둔 보조 확인입니다. 옆 회색 막대 Rhythm 64%와 다른 숫자이니, 이 문장을 말할 때 오른쪽 아래를 가리키세요.)

## 13. What this study does not show (20초)

> Four limits: only **7** people; everyone on their **own iPhone**, so the device may help; copied sentences while **seated**; and a **small test set**, so we report **intervals**, **not claims**.

한계 네 가지입니다. 인원이 7명뿐이고, 모두 자기 iPhone을 써서 기기 차이가 도움이 됐을 수 있고, 앉아서 문장을 따라 쳤고, 평가 표본이 적어서 단정 대신 구간을 보고합니다.

(화면 카드 "Small test set": 평가 표본 14개라 1개가 정확도를 7%p 움직이고, 그래서 +21%p도 확정이 아닙니다. 아래 한 줄: 익명 코드, 원본 키 입력 비공개, 수업이 끝나면 모든 데이터 삭제.)

## 14. 마무리 (30초)

> To sum up: typing **can pick out a person**, at least in a **small group**. From **five sentences** on a phone, we found the right typist **86%** of the time among **7 known** people, on a **new day**; chance is **14%**. Typos and corrections alone **beat chance**; adding them to rhythm gave **+21 points**, **not yet confirmed**. Try it on our **project page**. Thank you!

정리하면, 적어도 작은 그룹에서는 타이핑으로 사람을 가려낼 수 있습니다. 휴대폰에서 친 5문장으로, 다른 날, 미리 학습한 7명 중 맞는 사람을 86%의 경우 찾았습니다. 찍기는 14%입니다. 오타와 수정만으로도 찍기보다 높았고, 리듬에 더하면 +21%p였지만 아직 확정은 아닙니다. 프로젝트 페이지에서 직접 해 보세요. 감사합니다!

(화면: 86% 옆에 "right person among 7, on a new day / random guessing: 14%". RQ1 "57%, above chance", RQ2 "+21 points (95% interval −14 to +57), not confirmed", RQ3 "Far above chance on a new day: 86% (64% if trained on Day 1 only)". 오른쪽 QR과 페이지 주소. 마지막에 "Questions?")

---

질문 대비는 [QA.md](QA.md)에 있습니다. 특히 1번(인원), 7번(RQ2), 8번(Day 3로 조정하지 않았나), 14번(기기 효과)을 먼저 연습해 두세요.
