# 안전성 fixture

일반 **Markdown**과 ~~GFM~~을 표시한다.

<script>window.__markdownReaderXss = true;</script>

<img src="x" onerror="window.__markdownReaderImageXss = true">

[위험 링크](javascript:alert('xss'))

[상대 링크](./other.md)

[외부 링크](https://example.com)

![원격 이미지](https://example.com/tracker.png)

| 항목 | 값 |
| --- | ---: |
| 표 | 1 |

- [x] 완료
- [ ] 미완료

각주가 있다.[^note]

[^note]: 각주 본문.

