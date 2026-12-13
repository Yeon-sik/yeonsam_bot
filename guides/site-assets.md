# 연삼이 홈페이지 이미지와 글꼴

홈페이지와 게임 가이드에서 같은 파일을 사용한다. 게임의 버전과 기준일은 각 게임 JSON의 `release` 항목에서 수정한다. 저장소 루트에서 `python scripts/sync_game_fallbacks.py`를 실행하면 홈페이지 버전과 각 게임 페이지의 오프라인 데이터를 갱신한다. `--check` 옵션은 파일을 바꾸지 않고 누락된 갱신을 찾는다. 봇 실행 파일에 새 데이터를 넣으려면 [Windows 빌드 안내](../docs/local-bot-run.md)를 따른다.

| 파일 | 출처 |
| --- | --- |
| [연삼이 프로필](../docs/assets/yeonsam-avatar.png) | 2026-12-13에 확인한 Discord 연삼이 봇의 아바타 원본. 홈페이지와 로컬 관리자 패널에서 함께 사용 |
| [연삼이 야경](../docs/assets/yeonsam-canine.webp) | 아바타와 기존 도시 야경을 참고해 내장 ImageGen으로 편집한 WebP 이미지 |
| [연삼이 아이콘](../docs/assets/yeonsam.ico) | 프로필 원본을 16, 32, 48, 64, 256픽셀로 변환한 브라우저 탭 및 Windows 실행 파일 아이콘 |
| [Galmuri11 Bold](../docs/assets/fonts/Galmuri11-Bold.woff2) | [Galmuri 2.40.3](https://github.com/quiple/galmuri) · [SIL Open Font License](../docs/assets/fonts/LICENSE.txt) |
| [Lethal Company 배너](../docs/games/LethalCompany/steam-header.jpg) | [Steam 상점](https://store.steampowered.com/app/1966720/Lethal_Company/) |
| [R.E.P.O. 배너](../docs/games/REPO/steam-header.jpg) | [Steam 상점](https://store.steampowered.com/app/3241660/REPO/) |

## Lethal Company의 지도와 젭 이미지

2026-12-13에 Lethal Company Wiki의 공개 파일 정보에서 확인한 자료다. JSON의 `imagePage`는 업로더와 원본을 볼 수 있는 외부 설명 페이지다. 아래 12개 파일에는 개별 재배포 허가가 명시되지 않았다. [Fandom의 비문자 자료 안내](https://www.fandom.com/licensing)에 따라 각 파일의 설명 페이지로 연결하며, 파일을 저장소나 봇 실행 파일에 포함하지 않는다. 업로더가 원저작자 또는 권리자라는 뜻은 아니다. 지도마다 촬영 버전이 달라 최신 지형과 차이가 있을 수 있다.

| 대상 | 파일 설명 | 등록 사용자 |
| --- | --- | --- |
| The Company Monster (젭) | [Jeb_Image.png](https://lethal-company.fandom.com/wiki/File:Jeb_Image.png) | Pinexy |
| Experimentation | [Experimentationmap.jpg](https://lethal-company.fandom.com/wiki/File:Experimentationmap.jpg) | JowBidet |
| Assurance | [Assurancemap.jpg](https://lethal-company.fandom.com/wiki/File:Assurancemap.jpg) | JowBidet |
| Vow | [Vowmap.jpg](https://lethal-company.fandom.com/wiki/File:Vowmap.jpg) | JowBidet |
| Offense | [Offensemap.jpg](https://lethal-company.fandom.com/wiki/File:Offensemap.jpg) | JowBidet |
| March | [MarchMapNew.jpg](https://lethal-company.fandom.com/wiki/File:MarchMapNew.jpg) | Jurassic "the time period" |
| Adamance | [Adamance_moon_map.png](https://lethal-company.fandom.com/wiki/File:Adamance_moon_map.png) | Amaann789 |
| Rend | [Rend_Map_Log_Update_2024011.png](https://lethal-company.fandom.com/wiki/File:Rend_Map_Log_Update_2024011.png) | Naliat |
| Dine | [DineMap.png](https://lethal-company.fandom.com/wiki/File:DineMap.png) | SiriusWantsToDie |
| Titan | [Titanmap.png](https://lethal-company.fandom.com/wiki/File:Titanmap.png) | Naliat |
| Embrion | [Embrion_Map.png](https://lethal-company.fandom.com/wiki/File:Embrion_Map.png) | Loafbrett |
| Artifice | [Artifice_Moon.png](https://lethal-company.fandom.com/wiki/File:Artifice_Moon.png) | Loafbrett |

## 이미지와 공략 갱신

두 게임의 봇 첨부와 웹 확대 화면에는 게임 폴더에 있는 원본을 사용한다. 일반 카드와 검색 결과에는 최대 384픽셀로 줄인 WebP 미리보기를 쓴다. 아바타의 웹용 파일은 최대 120픽셀이다. 원본 파일을 교체하거나 새 항목을 추가할 때 저장소 루트에서 다음 순서로 실행한다.

1. 미리보기 제작 환경에만 Pillow를 설치한다. 이번 생성에는 Pillow 13.0.0을 사용했다.
2. `python scripts/guide_previews.py`로 원본과 미리보기의 해시를 대조하고 변경된 파일을 생성한다. 미리보기와 `scripts/guide-previews.json`을 함께 관리한다.
3. `python scripts/sync_game_fallbacks.py`로 각 HTML과 검색 인덱스를 동기화한다.
4. `python scripts/guide_previews.py --check`와 `python scripts/sync_game_fallbacks.py --check`로 배포 파일을 확인한다. 두 검사에는 Pillow가 필요 없다.

웹 보관함과 최근 본 목록은 게임별로 브라우저에 저장한다. 웹과 디스코드의 즐겨찾기는 서로 독립적이다. HTTPS나 localhost에서 원하는 게임 페이지 하단의 오프라인 저장을 누르면 현재 공략과 미리보기를 저장한다. 온라인에서는 네트워크를 우선하며 저장본은 같은 메뉴에서 갱신하거나 삭제한다. 로컬 HTML에서 복사한 링크는 PC 경로를 노출하지 않도록 공개 사이트 주소를 사용하므로 새 항목은 홈페이지 배포 후 공유한다.

개별 수치가 예전 조사를 바탕으로 하면 주제의 `research.baselineAt`에 조사일을 기록한다. 버전 확인일은 `release.verifiedAt`, 패치별 공개일과 출처는 `release.history`에서 관리한다.

## 야경 그림 편집 프롬프트

> Edit image 2, the ultrawide 2:1 night city website illustration. Replace its entire little white CRT robot with the exact existing cyborg DOG mascot from image 1. This is the Korean gaming Discord bot Yeonsam. Preserve the identity, facial proportions, pose and unmistakable design from image 1. No CRT robot, no headphones, no heart, no gamepad. The character must be a faithful head and chest portrait of the same beautifully faceted holographic translucent pink canine with two upright pointed angular black cyber ears, magenta wireframe triangular mesh over lilac glass, luminous circular pink pixel eyes, shiny black canine nose, friendly subtle smile and black mechanical collar with the small glowing pink pixel Y pendant. Keep the same 3/4 facing right direction and confident soft expression from image 1. Keep both ears fully visible with a little room above them. Include collar and Y tag fully. The bottom of the chest meets the bottom edge of the picture. Center the dog's head at 65% across the frame so the whole mascot fits within the middle-right, a large dominant portrait that fills about 90% of the height. Preserve the original 2:1 panoramic canvas, dark navy pixel-art urban skyline, low rooftop, distant windows, clouds, tiny stars and shooting star from image 2, keep the left third extremely dark with breathing space. Give the character refined crisp pixel art edges and rim lighting that fits the night palette, stay remarkably close to image 1, with full cyber mesh and mechanical detail. Seamless single integrated illustration. No words, no UI, no borders or watermark. Only the existing Y pendant mark.
