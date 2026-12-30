/* store.js: shared code for every shop page (header, footer, catalogue, prices, search, cart). */
(function () {
  "use strict";

  /* ---------- Shop settings: change these in one place ---------- */
  const SHOP = {
    whatsapp: "23058195560",
    instagram: "https://www.instagram.com/bsbeautyblossom2023/",
    tiktok: "https://www.tiktok.com/@bs.beauty.blossom",
    juiceAccount: "000450702685",
    shipping: { pickup: 0, postage: 125, delivery: 150 }
  };

  const CATEGORIES = [
    ["perfume", "Perfume"], ["skincare", "Skincare"], ["cosmetics", "Cosmetics"],
    ["body", "Body"], ["jewellery", "Jewellery"], ["gift", "Gifts"]
  ];

  /* ---------- Small helpers ---------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = v => String(v ?? "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  const money = n => "Rs " + Math.round(Number(n) || 0).toLocaleString("en-US");
  const key = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]/g, "");
  const words = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  const waLink = text => `https://wa.me/${SHOP.whatsapp}${text ? "?text=" + encodeURIComponent(text) : ""}`;
  const NO_IMAGE = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><rect width="400" height="400" fill="#f9e4ea"/><text x="200" y="208" text-anchor="middle" font-family="sans-serif" font-size="20" fill="#7a4a5c">Photo coming soon</text></svg>');

  // One handler for every broken picture on the page.
  document.addEventListener("error", e => {
    const img = e.target;
    if (img.tagName === "IMG" && !img.dataset.failed) { img.dataset.failed = "1"; img.src = NO_IMAGE; }
  }, true);

  /* ---------- Brands ----------
     The catalogue holds many spellings of one brand ("Charlotte tilburry", "Charlotte tilbury").
     Each entry is the name shown, then how its spellings start. A trailing $ means an exact match. */
  const BRANDS = [
    ["Charlotte Tilbury", "charlotte"], ["Medicube", "medicube"], ["Huda Beauty", "huda"], ["Anua", "anua"],
    ["Victoria’s Secret", "victoria"], ["Rare Beauty", "rarebeauty"], ["Kayali", "kayali"], ["Dior", "dior", "christiandior"],
    ["Sol de Janeiro", "soldej"], ["Fenty Beauty", "fenty"], ["NARS", "nars"], ["Natasha Denona", "natasha"],
    ["Sephora", "sephora"], ["Laneige", "laneige"], ["The Ordinary", "theordinary"], ["Maybelline", "maybel"],
    ["Yves Saint Laurent", "ysl", "yvessaint"], ["NYX", "nyx"], ["Pixi", "pixi"], ["Arencia", "arencia"],
    ["KIKO Milano", "kiko"], ["Timephoria", "timephoria"], ["Zara", "zara"], ["Pepe Jeans", "pepejeans"],
    ["Dolce & Gabbana", "dolce"], ["One/Size", "onesize"], ["MAC", "mac$"], ["L’Oréal", "loreal"],
    ["Makeup by Mario", "makeupbymario"], ["Paris Corner", "pariscorner"], ["Osma", "osma"],
    ["Bath & Body Works", "bathandbody"], ["SKIN1004", "centella", "skin1004"], ["Carolina Herrera", "carolinaherrera"],
    ["Valentino", "valentino"], ["Sabrina Carpenter", "sabrina"], ["Disney", "disney"], ["Lattafa", "lattafa", "lataffa"],
    ["Vaseline", "vaseline"], ["Dr. Althea", "dralthea"], ["Essence", "essence$"], ["OUAI", "ouai"], ["Kosas", "kosas"],
    ["Morphe", "morphe"], ["La Roche-Posay", "larocheposay"], ["Prada", "prada"], ["Lancôme", "lancome"],
    ["Kiehl’s", "keihl", "kiehl"], ["Real Techniques", "realtechnique"], ["Numbuzin", "numbuzin"],
    ["Giorgio Armani", "giorgioarmani", "armani"], ["Khadlaj", "khadlaj", "khaldlaj"], ["IN2IT", "in2it"],
    ["Make Up For Ever", "makeupforever"], ["Tarte", "tarte"], ["Beautyblender", "beautyblender"],
    ["Miu Miu", "muimui", "miumiu"], ["Rhode", "rhode"], ["SKINTIFIC", "skintific"], ["Benefit", "benefit"],
    ["Gisou", "gisou"], ["Jean Paul Gaultier", "jeanpaul"], ["Patrick Ta", "patrickta"], ["Embryolisse", "embryoliss"],
    ["Anastasia Beverly Hills", "anastasia"], ["Billie Eilish", "bilieeilish", "billieeilish"],
    ["Baccarat", "bacarrat", "baccarat"], ["Lanolips", "lanolips"], ["Revolution", "revolution"],
    ["Arabiyat Prestige", "arabiyat"], ["Elysia", "elysia"]
  ];

  function findBrand(text) {
    const k = key(text);
    if (!k) return "";
    const hit = BRANDS.find(([, ...starts]) => starts.some(s => s.endsWith("$") ? k === s.slice(0, -1) : k.startsWith(s)));
    return hit ? hit[0] : "";
  }

  function brandOf(p) {
    const known = findBrand(p.brand) || findBrand(p.name);
    if (known) return known;
    const raw = String(p.brand || "").trim();
    // Some brand boxes hold the full product name or a price. Showing those as a brand is worse than showing none.
    if (!raw || raw.length > 26 || !/[a-z]/i.test(raw) || key(raw) === key(p.name)) return "";
    return raw;
  }

  /* ---------- Prices and stock ---------- */
  function variantsOf(p) {
    const sizes = (Array.isArray(p.sizes) ? p.sizes : [])
      .map(s => ({ label: String(s?.label || "").trim() || "Standard", base: Number(s?.price) || 0 }))
      .filter(s => s.base > 0); // An option without a price can't be bought.
    const list = sizes.length ? sizes : (Number(p.basePrice) > 0 ? [{ label: "Default", base: Number(p.basePrice) }] : []);
    const discount = Number(p.discountPrice) || 0;
    return list.map(v => ({ ...v, price: discount > 0 && discount < v.base ? discount : v.base }));
  }

  function priceInfo(p) {
    const v = variantsOf(p);
    if (!v.length) return { price: 0, base: 0, sale: false, from: false };
    const low = v.reduce((a, b) => (b.price < a.price ? b : a));
    return { price: low.price, base: low.base, sale: low.price < low.base, from: v.some(x => x.price !== low.price) };
  }

  function isOut(p) {
    if (String(p.stockStatus || "").toLowerCase() === "out") return true;
    if (p.stock === undefined || p.stock === null || p.stock === "") return false;
    return Number(p.stock) <= 0;
  }

  const imagesOf = p => {
    const list = (Array.isArray(p.images) ? p.images : []).filter(Boolean);
    return list.length ? list : [p.imageURL || NO_IMAGE];
  };
  const categoryOf = p => { const c = String(p.category || "").toLowerCase().trim(); return c === "jewelry" ? "jewellery" : c; };

  /* ---------- Catalogue ---------- */
  const CACHE = "bbb-catalogue-v1";
  const CACHE_MS = 10 * 60 * 1000;
  let everything = null;

  const fromDoc = d => {
    const p = d.data() || {};
    return { ...p, id: d.id, createdAt: p.createdAt?.seconds || 0, updatedAt: 0 };
  };
  const visible = list => list.filter(p => p.active !== false);

  function readCache() {
    try {
      const c = JSON.parse(localStorage.getItem(CACHE));
      return c && Date.now() - c.at < CACHE_MS ? c.items : null;
    } catch { return null; }
  }

  function loadAll() {
    if (!everything) {
      const cached = readCache();
      everything = cached ? Promise.resolve(cached) : window.db.collection("products").where("active", "==", true).get().then(s => {
        const items = s.docs.map(fromDoc);
        try { localStorage.setItem(CACHE, JSON.stringify({ at: Date.now(), items })); } catch { /* storage full: carry on without a cache */ }
        return items;
      });
      everything.catch(() => { everything = null; });
    }
    return everything;
  }

  async function loadCategory(cat) {
    const cached = readCache();
    if (cached) return cached.filter(p => categoryOf(p) === cat);
    const s = await window.db.collection("products").where("category", "==", cat).get();
    return visible(s.docs.map(fromDoc));
  }

  async function loadNewest(n) {
    const s = await window.db.collection("products").orderBy("createdAt", "desc").limit(n).get();
    return visible(s.docs.map(fromDoc));
  }

  async function loadSale() {
    const s = await window.db.collection("products").where("discountPrice", ">", 0).get();
    return visible(s.docs.map(fromDoc)).filter(p => priceInfo(p).sale);
  }

  async function loadProduct(id) {
    const d = await window.db.collection("products").doc(id).get();
    return d.exists ? fromDoc(d) : null;
  }

  function searchProducts(items, query) {
    const terms = words(query).split(" ").filter(Boolean);
    if (!terms.length) return [];
    return items.map(p => {
      const name = words(p.name), brand = words(brandOf(p) + " " + (p.brand || ""));
      const rest = words([p.category, p.subcategory, p.description, ...(p.sizes || []).map(s => s?.label)].join(" "));
      let score = 0;
      for (const t of terms) {
        if (name.includes(t)) score += (" " + name).includes(" " + t) ? 6 : 3;
        else if (brand.includes(t)) score += 5;
        else if (rest.includes(t)) score += 1;
        else return null; // Every word has to appear somewhere.
      }
      return { p, score: score - (isOut(p) ? 2 : 0) };
    }).filter(Boolean).sort((a, b) => b.score - a.score).map(r => r.p);
  }

  /* ---------- Product card ---------- */
  function priceHTML(p) {
    const i = priceInfo(p);
    if (!i.price) return '<span class="price">Ask for price</span>';
    return `<span class="price">${i.from ? "From " : ""}${money(i.price)}</span>${i.sale ? ` <s class="was"><span class="sr">Before </span>${money(i.base)}</s>` : ""}`;
  }

  function card(p) {
    const brand = brandOf(p), out = isOut(p), i = priceInfo(p);
    const tag = out ? '<span class="tag tag-out">Sold out</span>' : i.sale ? `<span class="tag">Save ${money(i.base - i.price)}</span>` : "";
    return `<a class="card${out ? " is-out" : ""}" href="product.html?id=${encodeURIComponent(p.id)}">
      <span class="card-img"><img src="${esc(imagesOf(p)[0])}" alt="" loading="lazy" decoding="async">${tag}</span>
      <span class="card-brand">${esc(brand)}</span>
      <span class="card-name">${esc(p.name || "Product")}</span>
      <span class="card-price">${priceHTML(p)}</span>
    </a>`;
  }
  const skeleton = n => Array.from({ length: n }, () => '<span class="card skeleton" aria-hidden="true"><span class="card-img"></span><span class="bar"></span><span class="bar short"></span></span>').join("");
  const problem = msg => `<div class="notice"><p>${esc(msg)}</p><button class="btn" type="button" onclick="location.reload()">Try again</button></div>`;

  /* ---------- Cart (same saved format as the old site, so existing carts keep working) ---------- */
  const qtyOf = i => Math.max(1, Math.min(99, Math.floor(Number(i.quantity || i.qty)) || 1));
  const Cart = {
    get() { try { const c = JSON.parse(localStorage.getItem("cart")); return Array.isArray(c) ? c.filter(Boolean) : []; } catch { return []; } },
    save(items) { try { localStorage.setItem("cart", JSON.stringify(items)); } catch { toast("Your browser blocked saving the cart."); } this.badge(); },
    count() { return this.get().reduce((n, i) => n + qtyOf(i), 0); },
    qty: qtyOf,
    add(p, variant, qty) {
      const items = this.get();
      const size = variant.label;
      const found = items.find(i => i.productId === p.id && (i.size || "") === size);
      const sale = variant.price < variant.base;
      const fresh = {
        productId: p.id, name: p.name || "Product", brand: brandOf(p), size,
        displayName: size && size !== "Default" ? `${p.name} (${size})` : p.name,
        price: variant.price, basePrice: variant.base, oldPrice: sale ? variant.base : null, discountPrice: sale ? variant.price : null,
        imageURL: imagesOf(p)[0], category: categoryOf(p), addedAt: new Date().toISOString()
      };
      if (found) Object.assign(found, fresh, { quantity: Math.min(99, qtyOf(found) + qty) });
      else items.push({ ...fresh, quantity: qty });
      this.save(items);
    },
    badge() {
      const n = this.count();
      document.querySelectorAll("[data-cart-count]").forEach(el => { el.textContent = n; el.hidden = !n; });
      document.querySelectorAll("[data-cart-link]").forEach(el => el.setAttribute("aria-label", `Cart, ${n} item${n === 1 ? "" : "s"}`));
    }
  };
  window.addEventListener("storage", e => { if (e.key === "cart") Cart.badge(); });

  let toastTimer;
  function toast(msg, link) {
    let t = $("#toast");
    if (!t) { t = document.createElement("div"); t.id = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
    t.innerHTML = `<span>${esc(msg)}</span>${link ? `<a href="${esc(link.href)}">${esc(link.text)}</a>` : ""}`;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 4500);
  }

  /* ---------- Header, footer, search ---------- */
  const icon = d => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICONS = {
    menu: icon('<path d="M4 7h16M4 12h16M4 17h16"/>'), close: icon('<path d="M6 6l12 12M18 6L6 18"/>'),
    search: icon('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>'),
    bag: icon('<path d="M5.5 8.5h13l1 11.5h-15z"/><path d="M9 11V7a3 3 0 016 0v4"/>')
  };

  function buildChrome() {
    const type = new URLSearchParams(location.search).get("type");
    const links = [["new", "New in"], ...CATEGORIES, ["sale", "Sale"]]
      .map(([t, label]) => `<a href="category.html?type=${t}"${t === type && /category/.test(location.pathname) ? ' aria-current="page"' : ""}>${label}</a>`).join("");

    const head = $("#site-header");
    if (head) {
      head.innerHTML = `<a class="skip" href="#main">Skip to content</a>
      <div class="bar-top">
        <button class="icon-btn menu-btn" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="site-nav">${ICONS.menu}</button>
        <a class="logo" href="index.html">B’s Beauty Blossom</a>
        <div class="bar-actions">
          <button class="icon-btn" type="button" data-open-search aria-label="Search">${ICONS.search}</button>
          <a class="icon-btn" href="cart.html" data-cart-link aria-label="Cart">${ICONS.bag}<span class="badge" data-cart-count hidden>0</span></a>
        </div>
      </div>
      <nav id="site-nav" aria-label="Shop">
        <button class="icon-btn nav-close" type="button" aria-label="Close menu">${ICONS.close}</button>${links}
      </nav>
      <div class="scrim" hidden></div>`;

      const nav = $("#site-nav"), btn = $(".menu-btn"), scrim = $(".scrim");
      const setMenu = open => {
        nav.classList.toggle("open", open); scrim.hidden = !open;
        btn.setAttribute("aria-expanded", open); document.body.classList.toggle("locked", open);
        (open ? $(".nav-close") : btn).focus();
      };
      btn.onclick = () => setMenu(true);
      $(".nav-close").onclick = scrim.onclick = () => setMenu(false);
      document.addEventListener("keydown", e => { if (e.key === "Escape" && nav.classList.contains("open")) setMenu(false); });
      matchMedia("(min-width:1000px)").addEventListener("change", () => { nav.classList.remove("open"); scrim.hidden = true; document.body.classList.remove("locked"); });
    }

    const foot = $("#site-footer");
    if (foot) foot.innerHTML = `<div class="foot-in">
        <div><p class="logo">B’s Beauty Blossom</p><p>Perfume, skincare, cosmetics and gifts in Mauritius.</p></div>
        <nav aria-label="Categories">${CATEGORIES.map(([t, l]) => `<a href="category.html?type=${t}">${l}</a>`).join("")}</nav>
        <nav aria-label="Contact"><a href="${waLink()}" target="_blank" rel="noopener">WhatsApp 5819 5560</a><a href="${SHOP.instagram}" target="_blank" rel="noopener">Instagram</a><a href="${SHOP.tiktok}" target="_blank" rel="noopener">TikTok</a></nav>
      </div><p class="foot-end">© ${new Date().getFullYear()} B’s Beauty Blossom <a href="admin.html" rel="nofollow">Staff login</a></p>`;

    const dlg = document.createElement("dialog");
    dlg.id = "search"; dlg.setAttribute("aria-label", "Search products");
    dlg.innerHTML = `<form action="category.html" role="search"><input type="hidden" name="type" value="all">
        <label class="sr" for="search-input">Search products</label>
        <input id="search-input" name="q" type="search" placeholder="Try “vanilla”, “Dior” or “lip oil”" autocomplete="off" required>
        <button class="icon-btn" type="button" aria-label="Close search">${ICONS.close}</button></form>
        <div id="search-results" aria-live="polite"></div>`;
    document.body.appendChild(dlg);
    const input = $("#search-input"), box = $("#search-results");
    let run = 0, timer;
    const open = text => { if (!dlg.open) dlg.showModal(); if (typeof text === "string") input.value = text; input.focus(); loadAll().catch(() => {}); if (input.value) update(); };
    async function update() {
      const q = input.value.trim(), mine = ++run;
      if (q.length < 2) { box.innerHTML = ""; return; }
      try {
        const found = searchProducts(await loadAll(), q);
        if (mine !== run) return; // A newer search has started.
        box.innerHTML = found.length
          ? found.slice(0, 6).map(p => `<a class="hit" href="product.html?id=${encodeURIComponent(p.id)}"><img src="${esc(imagesOf(p)[0])}" alt="" width="56" height="56"><span><b>${esc(p.name)}</b><small>${esc(brandOf(p))}${isOut(p) ? " Sold out" : ""}</small></span><span>${priceHTML(p)}</span></a>`).join("") +
            `<a class="btn btn-main all" href="category.html?type=all&q=${encodeURIComponent(q)}">See all ${found.length} result${found.length === 1 ? "" : "s"}</a>`
          : `<p class="none">Nothing matches “${esc(q)}”. Check the spelling, or <a href="${waLink("Hi! Do you have " + q + "?")}" target="_blank" rel="noopener">ask us on WhatsApp</a>.</p>`;
      } catch { if (mine === run) box.innerHTML = '<p class="none">Search couldn’t load. Check your connection and try again.</p>'; }
    }
    input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(update, 130); });
    dlg.querySelector("button").onclick = () => dlg.close();
    dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); });
    document.addEventListener("click", e => { if (e.target.closest("[data-open-search]")) open(); });
    Cart.badge();
  }
  buildChrome();

  window.Store = { SHOP, CATEGORIES, BRANDS, $, esc, money, key, words, waLink, NO_IMAGE, brandOf, variantsOf, priceInfo, isOut, imagesOf, categoryOf, loadAll, loadCategory, loadNewest, loadSale, loadProduct, searchProducts, card, priceHTML, skeleton, problem, Cart, toast };
})();
