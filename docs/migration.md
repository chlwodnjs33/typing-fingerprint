# 연구실 컴퓨터로 옮기기 · 인수인계

수집 서버를 계속 켜 둘 수 있는 연구실 Windows 컴퓨터로 옮기는 절차와, 옮긴 시점(2026-12-02)의 진행 상황입니다.

## 묶음(zip)에 들어 있는 것

| 위치 | 내용 | git |
| --- | --- | --- |
| `typing-fingerprint/` | 코드, 문서, 문장 세트, 빌드된 화면(`frontend/dist`) | 올림 (dist 제외) |
| `typing-fingerprint/data/typing.db` | 연구 DB 스냅샷 (SQLite backup API로 만든 단일 파일) | **올리지 않음** (`.gitignore`) |
| `typing-fingerprint/.tools/fingerprint-invite-key.txt` | 개인 링크 서명 키. **바뀌면 기존 개인 링크가 모두 무효** | **올리지 않음** |
| `typing-fingerprint/.tools/fingerprint-admin-key.txt` | 연구자 화면 키. 참가자에게 주지 않음 | **올리지 않음** |
| `claude-session/` | Claude Code 대화 기록과 메모리 (이어서 작업할 때) | 올리지 않음 (프로젝트 폴더 밖) |

빠진 것: `.venv`, `node_modules`, 테스트용 임시 DB, 브라우저 캐시, v2 이전 백업(`.tools/backups`, 기존 PC에 남아 있음).

**스냅샷 이후 기존 PC에서는 서버를 다시 켜지 마세요.** 양쪽에 다른 데이터가 쌓이면 합치기 어렵습니다.

## 연구실 컴퓨터 준비

1. **설치**
   - Python 3.13: python.org에서 받고, "Add to PATH"를 체크합니다.
   - cloudflared: `winget install --id Cloudflare.cloudflared`
   - Git
   - Node.js 22는 선택 사항입니다. 화면을 다시 빌드할 때만 필요합니다.
2. **압축 풀기:** `typing-fingerprint` 폴더를 **OneDrive·Dropbox 같은 동기화 폴더 밖**에 둡니다. 예: `C:\research\typing-fingerprint`
   - 동기화 프로그램이 실행 중인 SQLite DB 파일을 잠그거나 덮어쓸 수 있습니다.
3. **환경 만들기:** 프로젝트 폴더에서 실행합니다.
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\setup.ps1
   .\.venv\Scripts\python.exe -m pip install -r analysis/requirements.txt
   ```
4. **확인**
   ```powershell
   .\.venv\Scripts\python.exe -m pytest tests -q                                # 37 passed
   .\.venv\Scripts\python.exe analysis/evaluate.py --db data/typing.db --describe   # P003 Day 1 한 줄
   ```
5. **공개 시작:** `start-public.cmd`를 실행합니다.
   - 새 `https://….trycloudflare.com` 주소가 나옵니다. `public-status.cmd`로 다시 볼 수 있습니다.
   - 주소는 터널을 다시 켤 때마다(재부팅 포함) 바뀝니다.

## 계속 켜 두기

- **전원:** 설정 → 전원에서 절전(잠자기)을 "안 함"으로 둡니다.
- **재부팅 대비:** Windows 업데이트로 재부팅되면 서버와 터널이 꺼집니다.
  - 작업 스케줄러에 "로그온 시 `start-public.cmd` 실행"을 등록해 두면 자동으로 다시 켜집니다.
  - 이때 주소가 바뀌므로 `public-status.cmd`로 새 주소를 확인합니다.
- **네트워크:** 학교망에서 외부로 나가는 HTTPS(443)가 막혀 있으면 터널이 안 됩니다. 처음 한 번 휴대폰 LTE로 주소가 열리는지 확인하세요.

## 주소가 바뀐 뒤 참가자 안내

참가자 브라우저의 연결 정보는 주소(origin)마다 따로 저장됩니다. 그래서 **진행 중인 참가자는 새 주소의 개인 링크로 들어와야** 이전 기록이 이어집니다.
- 새 주소 뒤에 `/?admin`을 붙여 연구자 화면을 엽니다. 키는 `.tools/fingerprint-admin-key.txt`에 있습니다.
- 그 화면에서 참가자별 개인 링크를 만듭니다.
- 서명 키가 같으면 링크도 같은 참가자로 연결됩니다.
- 처음 오는 참가자는 새 주소만 보내면 됩니다. 번호는 자동으로 붙습니다.

## git에 올리기 (비공개 저장소)

```powershell
git init
git add .
git status                       # data/typing.db, .tools/ 가 목록에 없어야 함
git check-ignore -v data/typing.db .tools/fingerprint-invite-key.txt   # 둘 다 .gitignore 규칙이 출력돼야 함
git commit -m "Initial import"
```
GitHub에 **Private** 저장소를 만든 뒤 `git branch -M main` → `git remote add origin …` → `git push -u origin main`으로 올립니다.

## Claude Code 대화 이어가기

1. 연구실 컴퓨터에서 프로젝트 폴더를 열고 Claude Code를 한 번 실행했다가 종료합니다. `%USERPROFILE%\.claude\projects\` 아래에 이 폴더용 디렉터리가 생깁니다.
   - 이름은 경로의 영문·숫자 외 문자를 `-`로 바꾼 형태입니다. 예: `C--research-typing-fingerprint`
2. `claude-session\` 안의 파일과 폴더를 모두 그 디렉터리에 복사합니다.
   - 대화 기록: `7006f2a9-….jsonl`과 같은 이름의 폴더
   - 메모리: `memory\` 폴더
3. 프로젝트 폴더에서 `claude --resume`을 실행하거나, VS Code의 대화 기록에서 이전 대화를 고릅니다.

이어지지 않아도 이 문서와 `docs/` 문서만으로 작업을 계속할 수 있습니다.

## 진행 상황 (2026-12-02)

**수집**
- 완료: P003(팀원 본인) Day 1, 26/26문장 + 설문. 아이폰, 품질 플래그 0.
- Day 2는 11/30 23:32 이후 언제든 가능합니다. 새 주소의 개인 링크로 하면 됩니다.
- 친구 2명은 Day 1 시작 전에 서버가 꺼져서 기록이 없습니다. 새 주소로 다시 보내면 됩니다.
- P002, qwer, qweras는 11월 초 테스트 세션이라 분석에서 제외됩니다.
- 목표는 마일스톤 기준 30명 × 3일입니다. 아이폰을 권장하며, 갤럭시는 따로 분석합니다.

**분석**
- 본 실험: [study.md](study.md)
  - 마일스톤 특징 12개, A/B/C/D(+S, E), LR/SVM/RF(+GBDT)
  - Day 2로 선택하고 Day 3는 `--final`로 한 번만 평가
- 추가 분석: [analysis.md](analysis.md) (문장별 점수 결합, EER, 고정 텍스트)
- 실제 데이터 평가는 아직 없습니다(참가자 1명).
  - 참가자 2명 이상의 Day 1이 모이면 `same_day` 파일럿을 볼 수 있습니다.
  - Day 2가 모이면 `dev`를 볼 수 있습니다.

**다음 할 일**
1. 연구실 컴퓨터에서 공개 시작 → 새 주소 확인
2. 친구들에게 새 주소, 본인에게 개인 링크 전달
3. 참가자 모집 확대 (최소 6~10명, 목표 30명)
4. 데이터가 들어오면 `--describe`로 품질을 확인하고 `study.py`로 결과를 냄
