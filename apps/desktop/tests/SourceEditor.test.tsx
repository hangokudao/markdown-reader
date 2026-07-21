// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SourceEditor } from "../src/SourceEditor";

const hosts: HTMLDivElement[] = [];
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  hosts.splice(0).forEach((host) => host.remove());
});

describe("SourceEditor", () => {
  it("names the actual editable textbox and keeps it mounted while hidden", () => {
    const host = document.createElement("div");
    document.body.append(host);
    hosts.push(host);
    const root = createRoot(host);
    const onChange = vi.fn();

    act(() => {
      root.render(
        <SourceEditor
          initialValue={"# Document\r\n"}
          isVisible
          onChange={onChange}
          readOnly={false}
        />,
      );
    });

    const textbox = host.querySelector<HTMLElement>(
      '[role="textbox"][aria-label="Markdown 소스 편집기"]',
    );
    expect(textbox).not.toBeNull();

    act(() => {
      root.render(
        <SourceEditor
          initialValue={"ignored replacement"}
          isVisible={false}
          onChange={onChange}
          readOnly
        />,
      );
    });

    expect(
      host.querySelector('[role="textbox"][aria-label="Markdown 소스 편집기"]'),
    ).toBe(textbox);

    act(() => root.unmount());
  });
});
