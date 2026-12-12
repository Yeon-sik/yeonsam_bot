# 연삼이 운영과 배포

첫 실행과 토큰 설정은 [로컬 봇 실행 안내](../docs/local-bot-run.md)에 정리했습니다. 프로그램을 교체할 때는 런처를 종료하고 기존 `.env`와 `data` 폴더를 유지합니다.

## 연결 상태와 로그

관리자 패널은 기본적으로 `http://127.0.0.1:8787/`에서 열립니다. 패널은 약 3초마다 현재 프로세스와 `http://127.0.0.1:8788/health`를 확인합니다.

| 패널 | HTTP 상태 | 의미 |
| --- | --- | --- |
| 연결 대기 | 503 · `starting` | 첫 연결을 준비합니다. |
| 연결됨 | 200 · `ok` | Discord에서 준비 완료 또는 세션 복구 이벤트를 받았습니다. |
| 재연결 중 | 503 · `reconnecting` | Discord와 연결이 끊겨 다시 접속합니다. |

연결이 끊겨도 프로세스가 실행 중이면 우선 자동 복구를 기다립니다. 패널에 오류 종료가 표시되면 최근 로그를 확인합니다. 패널은 현재 파일 끝의 12,000자를 읽습니다. 런처는 약 2 MiB마다 파일을 교체하고 `data/admin/bot.log.1`부터 `bot.log.3`까지 이전 파일 3개를 보관합니다. `BOT_DATA_DIR`을 설정하면 해당 위치의 `admin` 폴더를 사용합니다.

## Windows 배포

[Windows bot release](../.github/workflows/windows-bot-release.yml)는 수동 빌드와 태그 배포를 구분합니다.

1. GitHub Actions에서 **Windows bot release → Run workflow**를 실행하면 Python 3.12 x64로 빌드합니다. 가이드 파일과 미리보기, 실행 파일 자체 검사, Python 단위 테스트를 통과하면 **YeonsamBot-Windows-x64**에 실행 파일과 체크섬을 14일간 보관합니다. 수동 빌드는 릴리스를 게시하지 않습니다.
2. 배포할 커밋에 `bot-v1.0.0` 같은 **새 태그**를 원격으로 푸시하면 동일한 검사를 거칩니다. 기존 태그를 이동하거나 삭제할 때는 실행하지 않습니다. 게시 단계에서 태그의 커밋과 체크섬을 재확인한 뒤 GitHub Releases에 두 파일과 릴리스 노트를 공개합니다. 이 단계만 저장소 쓰기 권한을 사용합니다.
3. 실행 파일과 `YeonsamBot.exe.sha256`을 같은 폴더에 내려받은 뒤 PowerShell에서 아래 결과가 `True`인지 확인합니다. 체크섬은 다운로드한 파일의 손상 여부를 확인하는 용도입니다. 배포 파일에는 Windows 코드 서명이 없습니다.

```powershell
$expected = ((Get-Content -LiteralPath .\YeonsamBot.exe.sha256 -Raw) -split '\s+')[0]
(Get-FileHash -LiteralPath .\YeonsamBot.exe -Algorithm SHA256).Hash -eq $expected
```

빌드에는 Discord 토큰이 필요하지 않습니다. 실행 파일은 원본 게임 이미지와 JSON을 포함합니다. 웹 전용 미리보기, 사용자 설정 및 데이터베이스는 배포 대상에서 제외됩니다.

## Steam 업데이트 검토

[Steam guide review](../.github/workflows/steam-guide-review.yml)는 기본 브랜치에서 매일 한국 시간 오전 9시 17분에 실행되도록 설정했습니다. 수동으로도 실행할 수 있습니다. GitHub Actions 실행 결과의 **Summary**에서 게임별 공지와 링크를 확인합니다. 로컬에서는 `requirements.txt` 의존성이 있는 Python으로 `python scripts/review_steam_guides.py`를 실행합니다.

기존 봇의 [Steam 공지 설정](../bot/config/patch_sources.json)과 동일한 피드를 사용합니다. 두 게임별로 최대 10건을 조회하고 공략 JSON의 `release.verifiedAt` 당일부터 공개된 공지를 비교합니다. 확인일에 시각이 없어 당일 새 공지를 놓치지 않도록 같은 날도 포함합니다. 이미 기록한 공식 출처와 일치하는 공지는 건너뜁니다. 공지 누락을 방지하기 위해 검토 후보에는 행사나 베타 소식이 섞일 수 있습니다.

- 정식 버전 변경 여부, 배포일, 항목별 수치와 출처를 검토합니다. 새 정식 버전을 확인한 경우에만 해당 내용을 갱신합니다.
- 검토를 마친 날짜를 `release.verifiedAt`에 기록합니다. 개별 수치의 확인일은 그 항목을 실제로 검토했을 때 갱신합니다.
- 게임 JSON 변경 후 `python scripts/sync_game_fallbacks.py`를 실행하고 이미지가 바뀌면 `python scripts/guide_previews.py`로 미리보기를 다시 만듭니다. 둘 다 `--check`로 검증할 수 있습니다.
- 10건 전체가 확인일 이후라면 더 오래된 공지까지 확인합니다. Steam 조회 실패 또는 빈 응답은 작업 실패로 기록되며 다른 게임의 결과는 남습니다.

이 작업은 검토 목록만 생성합니다. Discord 알림은 기존 봇 설정에 따르며 공략이나 버전 번호는 자동으로 변경하지 않습니다. GitHub Actions의 예약 실행은 부하에 따라 지연될 수 있습니다.

참고할 공식 문서는 [Discord 세션 복구](https://discordpy.readthedocs.io/en/stable/api.html#discord.on_resumed), [Steam 뉴스 API](https://partner.steamgames.com/doc/webapi/ISteamNews#GetNewsForApp), [GitHub 예약 실행](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule), [GitHub CLI 릴리스 생성](https://cli.github.com/manual/gh_release_create)입니다.
