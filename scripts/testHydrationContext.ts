import React from "react";
import { renderToString } from "react-dom/server";
import { CartProvider, useCart } from "../src/context/CartContext";
import { PosterImagesProvider, usePosterImages } from "../src/context/PosterImagesContext";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

function Probe() {
  const { totalItemsCount } = useCart();
  const { isPosterImported, getProductImage } = usePosterImages();
  return React.createElement(
    "div",
    null,
    React.createElement("span", { "data-cart": totalItemsCount }, `cart:${totalItemsCount}`),
    React.createElement("span", { "data-poster": String(isPosterImported) }, `poster:${isPosterImported}`),
    React.createElement("span", null, getProductImage("test-id", "/fallback.png"))
  );
}

function run() {
  // 1. Server render (no localStorage)
  const serverHtml = renderToString(
    React.createElement(
      CartProvider,
      null,
      React.createElement(PosterImagesProvider, null, React.createElement(Probe))
    )
  );
  assert(serverHtml.includes("cart:0"), `Expected cart:0 on server, got: ${serverHtml}`);
  assert(serverHtml.includes("poster:false"), `Expected poster:false on server, got: ${serverHtml}`);

  // 2. Client initial render simulation WITH populated localStorage
  const savedCart = JSON.stringify([{ id: "c1", name: "Cisco Switch", category: "Networking", quantity: 2 }]);
  const savedPoster = JSON.stringify({
    products: { "test-id": "data:image/png;base64,AAA" },
    services: {},
    masterPoster: "/assets/deysla-solutions-library.png",
    timestamp: 123456,
  });

  const store: Record<string, string> = {
    deysla_enquiry_items: savedCart,
    deysla_extracted_poster_catalog: savedPoster,
  };

  (globalThis as any).localStorage = {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => {
      store[k] = v;
    },
    removeItem: (k: string) => {
      delete store[k];
    },
  };

  try {
    const clientInitialHtml = renderToString(
      React.createElement(
        CartProvider,
        null,
        React.createElement(PosterImagesProvider, null, React.createElement(Probe))
      )
    );

    // Initial render must match server render identically (no hydration mismatch)
    assert(
      clientInitialHtml === serverHtml,
      `Hydration mismatch! Server="${serverHtml}" vs ClientInitial="${clientInitialHtml}"`
    );
    // Existing localStorage data must remain untouched
    assert(store.deysla_enquiry_items === savedCart, "Cart localStorage was overwritten!");
    assert(store.deysla_extracted_poster_catalog === savedPoster, "Poster localStorage was overwritten!");
  } finally {
    delete (globalThis as any).localStorage;
  }

  console.log("PASS: CartContext & PosterImagesContext initial render matches SSR even with populated localStorage");
}

run();
