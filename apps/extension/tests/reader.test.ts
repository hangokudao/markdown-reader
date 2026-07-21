import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { toggleGitHubReader } from "../src/reader";

function makeVisible(element: HTMLElement, width = 720, height = 500): void {
  element.getBoundingClientRect = () =>
    ({
      bottom: height,
      height,
      left: 0,
      right: width,
      top: 0,
      width,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;
}

beforeEach(() => {
  document.documentElement.style.overflow = "auto";
  document.body.inert = false;
  document.getElementById("markdown-reader-overlay")?.remove();
  document.body.innerHTML = "";
});

afterEach(() => {
  document.getElementById("markdown-reader-overlay")?.remove();
  document.body.inert = false;
  document.body.innerHTML = "";
});

describe("toggleGitHubReader", () => {
  it("opens the highest-value visible Markdown article and closes idempotently", () => {
    const previousFocus = document.createElement("button");
    previousFocus.textContent = "before";
    document.body.append(previousFocus);
    previousFocus.focus();

    const short = document.createElement("article");
    short.className = "markdown-body";
    short.textContent = "짧지만 기준 길이를 넘기는 Markdown 문서입니다. 선택되면 안 되는 후보입니다.";
    makeVisible(short);
    document.body.append(short);

    const readme = document.createElement("section");
    readme.dataset.testid = "readme";
    const long = document.createElement("article");
    long.className = "markdown-body";
    long.innerHTML = "<h1>README</h1><p>개발자를 위한 충분히 긴 프로젝트 설명과 사용 방법을 담은 문서입니다.</p><h2>설치</h2><p>설치 절차입니다.</p>";
    makeVisible(long);
    readme.append(long);
    document.body.append(readme);

    expect(toggleGitHubReader()).toBe("opened");
    const overlay = document.getElementById("markdown-reader-overlay");
    expect(overlay?.textContent).toContain("README");
    expect(document.body.inert).toBe(true);

    expect(toggleGitHubReader()).toBe("closed");
    expect(document.getElementById("markdown-reader-overlay")).toBeNull();
    expect(document.body.inert).toBe(false);
    expect(document.activeElement).toBe(previousFocus);
  });

  it("rebuilds only allowlisted content and rewrites fragment IDs", () => {
    const article = document.createElement("article");
    article.className = "markdown-body";
    article.innerHTML = `
      <h1 id="title" onclick="alert(1)">Security</h1>
      <p>보안 검증에 충분한 길이를 가진 Markdown 본문이며 링크와 이미지를 포함합니다.</p>
      <a href="#title" target="_blank" ping="https://tracker.example">제목</a>
      <a href="javascript:alert(1)">위험 링크</a>
      <img src="data:text/html,bad" onerror="alert(1)">
      <img src="https://example.com/image.png" srcset="https://example.com/large.png 2x">
      <input type="text" value="interactive">
      <input type="checkbox" name="task" value="secret" checked>
      <script>window.bad = true</script>
      <svg><a href="https://tracker.example"><text>SVG</text></a></svg>
      <video src="https://tracker.example/video.mp4"></video>
      <custom-box data-track="secret"><p>보존할 텍스트</p></custom-box>
      <button>복제하면 안 됨</button>
    `;
    makeVisible(article);
    document.body.append(article);

    expect(toggleGitHubReader()).toBe("opened");
    const overlay = document.getElementById("markdown-reader-overlay");
    const heading = overlay?.querySelector("h1");
    const fragment = overlay?.querySelector<HTMLAnchorElement>('a[href^="#"]');
    const unsafeLink = Array.from(overlay?.querySelectorAll("a") ?? []).find(
      (link) => link.textContent === "위험 링크",
    );

    expect(heading?.id).toMatch(/^markdown-reader-content-/);
    expect(heading?.hasAttribute("onclick")).toBe(false);
    expect(fragment?.getAttribute("href")).toBe(`#${heading?.id}`);
    expect(fragment?.hasAttribute("target")).toBe(false);
    expect(fragment?.hasAttribute("ping")).toBe(false);
    expect(unsafeLink?.hasAttribute("href")).toBe(false);
    expect(overlay?.querySelectorAll("img")).toHaveLength(1);
    expect(overlay?.querySelector("img")?.getAttribute("src")).toBe(
      "https://example.com/image.png",
    );
    expect(overlay?.querySelector("img[srcset]")).toBeNull();
    expect(overlay?.querySelector('input[type="text"]')).toBeNull();
    const checkbox = overlay?.querySelector<HTMLInputElement>(
      'input[type="checkbox"]',
    );
    expect(checkbox?.disabled).toBe(true);
    expect(checkbox?.tabIndex).toBe(-1);
    expect(checkbox?.hasAttribute("name")).toBe(false);
    expect(checkbox?.hasAttribute("value")).toBe(false);
    expect(
      overlay?.querySelector(
        ".markdown-reader-article script, .markdown-reader-article button, .markdown-reader-article svg, .markdown-reader-article video, .markdown-reader-article custom-box",
      ),
    ).toBeNull();
    expect(overlay?.textContent).toContain("보존할 텍스트");
  });

  it("returns not-found without changing the page", () => {
    document.body.innerHTML = '<main><p>일반 GitHub 페이지입니다.</p></main>';

    expect(toggleGitHubReader()).toBe("not-found");
    expect(document.getElementById("markdown-reader-overlay")).toBeNull();
    expect(document.body.inert).toBe(false);
  });
});
