import { toggleGitHubReader, type ReaderToggleResult } from "./reader";
import { classifySupportedGitHubUrl } from "./pageKind";

const defaultTitle = "Markdown 읽기 보기";

async function setIndicator(
  tabId: number,
  result: ReaderToggleResult | "error",
): Promise<void> {
  if (result === "opened" || result === "closed") {
    await Promise.all([
      chrome.action.setBadgeText({ tabId, text: "" }),
      chrome.action.setTitle({ tabId, title: defaultTitle }),
    ]);
    return;
  }

  const title =
    result === "unsupported"
      ? "GitHub 페이지에서 사용할 수 있습니다."
      : result === "not-found"
        ? "이 페이지에서 렌더링된 Markdown을 찾지 못했습니다."
        : "읽기 보기를 열 수 없습니다.";

  await Promise.all([
    chrome.action.setBadgeBackgroundColor({ color: "#b42318" }),
    chrome.action.setBadgeText({ tabId, text: "!" }),
    chrome.action.setTitle({ tabId, title }),
  ]);
}

chrome.action.onClicked.addListener((tab) => {
  void (async () => {
    if (tab.id === undefined) return;

    if (!tab.url || classifySupportedGitHubUrl(tab.url) === null) {
      await setIndicator(tab.id, "unsupported");
      return;
    }

    try {
      const [injection] = await chrome.scripting.executeScript({
        func: toggleGitHubReader,
        target: { tabId: tab.id },
      });
      const result = injection?.result as ReaderToggleResult | undefined;

      if (result === "opened") {
        await chrome.scripting
          .removeCSS({
            files: ["reader.css"],
            target: { tabId: tab.id },
          })
          .catch(() => undefined);
        await chrome.scripting.insertCSS({
          files: ["reader.css"],
          target: { tabId: tab.id },
        });
      } else if (result === "closed") {
        await chrome.scripting.removeCSS({
          files: ["reader.css"],
          target: { tabId: tab.id },
        });
      }

      await setIndicator(tab.id, result ?? "error");
    } catch {
      await setIndicator(tab.id, "error");
    }
  })();
});
