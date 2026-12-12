import { strict as assert } from "node:assert";
import { JSDOM } from "jsdom";

import {
  computeAnchor,
  isAnnotatableElement,
  observeAnchors,
  stampAnchors,
} from "../../src/modules/harness/annotation/anchorStamper";
import {
  deriveAnchorUuid,
  isCommentUuid,
} from "../../src/modules/harness/annotation/identityDerivation";

function createDocument(bodyHtml: string) {
  const dom = new JSDOM(`<!doctype html><html><body>${bodyHtml}</body></html>`);
  const document = dom.window.document;
  return { dom, document, root: document.body };
}

const NAMESPACE = "6f1b1d5e-0f1a-4a0a-9a0a-2b1c3d4e5f60";

describe("annotation anchor stamper", () => {
  it("computes deterministic structural anchors", () => {
    const { document, root } = createDocument(
      '<main data-role="main"><section class="a"><button id="run">Run</button><button>Other</button></section></main>',
    );
    const first = document.querySelector("#run")!;
    const second = document.querySelectorAll("button")[1]!;
    assert.equal(
      computeAnchor(first, root),
      "main[data-role=main]:1/section:1/button#run:1",
    );
    assert.equal(
      computeAnchor(second, root),
      "main[data-role=main]:1/section:1/button:1",
    );
    first.textContent = "Run again";
    assert.equal(
      computeAnchor(first, root),
      "main[data-role=main]:1/section:1/button#run:1",
    );
  });

  it("returns an empty anchor outside the surface root", () => {
    const { document, root } = createDocument('<div id="inside"></div>');
    const outside = document.createElement("div");
    assert.equal(computeAnchor(outside, root), "");
    assert.equal(computeAnchor(root, root), "");
  });

  it("skips non-annotatable elements", () => {
    const { document, root } = createDocument(
      '<div id="keep"></div><script></script><style></style><div data-zs-annotation-ignore><span id="skip"></span></div>',
    );
    assert.equal(isAnnotatableElement(document.querySelector("#keep")!), true);
    assert.equal(
      isAnnotatableElement(document.querySelector("script")!),
      false,
    );
    assert.equal(isAnnotatableElement(document.querySelector("#skip")!), false);
    const result = stampAnchors({ root, namespace: NAMESPACE });
    assert.deepEqual(result.anchors.sort(), ["div#keep:1"].sort());
    assert.equal(
      document.querySelector("script")!.hasAttribute("data-zs-anchor"),
      false,
    );
  });

  it("derives stable comment identities per anchor", () => {
    const { document, root } = createDocument(
      '<div id="a"></div><div id="b"></div>',
    );
    const first = stampAnchors({ root, namespace: NAMESPACE });
    const a = document.querySelector("#a")!;
    const b = document.querySelector("#b")!;
    assert.equal(a.getAttribute("data-zs-anchor"), "div#a:1");
    assert.equal(
      a.getAttribute("data-od-comment-id"),
      deriveAnchorUuid(NAMESPACE, "div#a:1"),
    );
    assert.notEqual(
      a.getAttribute("data-od-comment-id"),
      b.getAttribute("data-od-comment-id"),
    );
    assert.equal(isCommentUuid(a.getAttribute("data-od-comment-id")!), true);

    const second = stampAnchors({ root, namespace: NAMESPACE });
    assert.equal(second.minted, 0);
    assert.equal(second.reused, 2);
    assert.deepEqual(second.identities, first.identities);
  });

  it("mints a fresh identity for new anchors and keeps adopted identities", () => {
    const { document, root } = createDocument('<div id="a"></div>');
    const adopted = { "div#a:1": "11111111-2222-5333-8444-555555555555" };
    const result = stampAnchors({ root, namespace: NAMESPACE, adopted });
    assert.equal(
      document.querySelector("#a")!.getAttribute("data-od-comment-id"),
      "11111111-2222-5333-8444-555555555555",
    );
    assert.equal(result.adopted, 1);

    const extra = document.createElement("div");
    extra.id = "b";
    root.append(extra);
    const next = stampAnchors({ root, namespace: NAMESPACE, adopted });
    assert.equal(next.minted, 1);
    assert.equal(
      next.identities["div#b:1"],
      deriveAnchorUuid(NAMESPACE, "div#b:1"),
    );
  });

  it("adopts an identity already present in the DOM", () => {
    const { document, root } = createDocument(
      '<div id="a" data-od-comment-id="99999999-2222-5333-8444-555555555555"></div>',
    );
    const result = stampAnchors({ root, namespace: NAMESPACE });
    assert.equal(
      document.querySelector("#a")!.getAttribute("data-od-comment-id"),
      "99999999-2222-5333-8444-555555555555",
    );
    assert.equal(
      result.identities["div#a:1"],
      "99999999-2222-5333-8444-555555555555",
    );
  });

  it("never reuses one identity for two anchors", () => {
    const { document, root } = createDocument(
      '<div id="a" data-od-comment-id="99999999-2222-5333-8444-555555555555"></div><div id="b" data-od-comment-id="99999999-2222-5333-8444-555555555555"></div>',
    );
    const result = stampAnchors({ root, namespace: NAMESPACE });
    const ids = Object.values(result.identities);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(
      document.querySelector("#a")!.getAttribute("data-od-comment-id"),
      "99999999-2222-5333-8444-555555555555",
    );
    assert.notEqual(
      document.querySelector("#b")!.getAttribute("data-od-comment-id"),
      "99999999-2222-5333-8444-555555555555",
    );
  });

  it("stamps nodes added after the initial pass", async () => {
    const { document, root } = createDocument('<div id="a"></div>');
    stampAnchors({ root, namespace: NAMESPACE });
    const observer = observeAnchors({ root, namespace: NAMESPACE });
    const added = document.createElement("span");
    added.id = "late";
    root.append(added);
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(added.getAttribute("data-zs-anchor"), "span#late:1");
    assert.equal(
      added.getAttribute("data-od-comment-id"),
      deriveAnchorUuid(NAMESPACE, "span#late:1"),
    );
    observer.disconnect();
  });
});
