# DSH Next-Turn Ghost

[English](README.md) | [繁體中文](README.zh-TW.md) | [简体中文](README.zh-CN.md) | [日本語](README.ja.md) | [한국어](README.ko.md) | [Español](README.es.md)

**버전 0.11.0** · MIT · DeepSeek Harness Web/Desktop 플러그인

답변 중인 같은 모델이 응답 끝의 숨겨진 Markdown 정의에 다음 입력을 예측해 빈 입력창에 회색 고스트 텍스트로 표시합니다. 추가 추론, 보조 모델, API 키, 텔레메트리, 외부 엔드포인트가 없습니다.
- **로컬 개인화(v0.10)**: 낮은 순위 후보를 직접 선택하거나 고스트가 없을 때도 직접 입력해 전송한 모든 문장에서 학습합니다. localStorage에는 수치 특징 가중치와 횟수만 저장하며 원문은 저장하지 않습니다. 신호가 3개 미만이면 재정렬하지 않고 설정에서 학습 내용 확인·삭제가 가능합니다.

## 기능

- 서로 다른 다음 행동 2–3개를 ` ⟂ `(U+27C2)로 구분해 제안할 수 있습니다. 키캡은 `1/3`처럼 위치를 표시하며 `↑／↓`로 순환 선택합니다. 단일 후보 구형식도 호환됩니다.
- 기본 `Tab`, 설정 시 맨 `→` 키. 현재 선택한 후보만 편집 가능한 초안으로 삽입하며 자동 전송하지 않습니다. `Esc`로 닫고, 입력하면 숨고, 지우면 다시 나타납니다.
- 프롬프트는 서로 다른 next action/발화 목적을 요구하고, 앵무새식 되묻기와 공허한 맞장구가 1순위가 되는 것을 금지합니다. 비슷한 채움말보다 적은 후보를 허용하며 클라이언트가 어휘상 중복도 제거합니다.
- 실험적 `actionableOnly`는 동작 어휘가 있는 실행 가능한 후보만 표시합니다. 단순 맞장구, 반복 질문, 비행동 관찰을 숨기며 남는 후보가 없으면 고스트를 표시하지 않습니다. 의미 분류기가 아니므로 유용한 질문을 숨길 수 있고 기본값은 꺼짐입니다.
- 설정: 활성화, 길이 20–300, 키캡, Tab/Right, actionableOnly, 기본값 복원.
- 길이는 Unicode code point 기준으로 안전하게 자릅니다. Host는 subagent/side/delegated 세션을 제외하며 구조화 출력 생략은 프롬프트 지침일 뿐입니다.
- 개인정보: 예측은 원본 assistant 텍스트에 남아 로그·내보내기·백업에 포함될 수 있습니다. 비밀 채널이 아닙니다.

## GitHub에서 설치

1. DeepSeek Harness에서 **Plugins → Discover → Add index source**를 엽니다.
2. `https://github.com/ryan9611/dsh-next-turn-ghost`를 붙여넣습니다.
3. **Settings → Next-Turn Ghost**를 엽니다.

현재는 자체 공개 GitHub 인덱스이며 dshmarket 기본 등재는 확인되지 않았습니다. npm 배포는 필요하지 않습니다.

## 설정 키

`enabled:true`, `maxPredictionChars:140`(20–300), `showKeyHint:true`, `acceptKey:Tab`(또는 `Right`), `actionableOnly:false`(실험적). volatile Config로 즉시 반영되며 기본값 복원은 다섯 재정의를 모두 해제합니다. 키보드는 편집 가능한 입력창에 포커스가 있을 때만 처리하고 IME 조합·수정 키 입력은 가로채지 않습니다. Host 지침 변경은 DSH 전체 재시작이 필요합니다.

## 개발

`npm test`는 적대적 Markdown, 안정적 nodes store, React 19 + jsdom 통합, IME, 기록 정리를 검증합니다. 자세한 내용은 [CHANGELOG.md](CHANGELOG.md), [SECURITY.md](SECURITY.md), [LICENSE](LICENSE).
