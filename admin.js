/* admin.js: orders, products and homepage settings.
   The UID list only decides what this page shows. The Firebase rules are what protect the data. */
(function () {
  "use strict";
  const ALLOWED_UIDS = ["nyQYzolZI2fLFqIkAPNHHbcSJ2p1", "w5jtigflSVezQwUvnsgM7AY4ZK73"];
  const auth = firebase.auth(), db = firebase.firestore(), rtdb = firebase.database(), storage = firebase.storage();
  const { esc, money, toast } = Store;
  const $ = id => document.getElementById(id);
  const show = (el, on) => el.classList.toggle("hide", !on);
  const PER_PAGE = 20;

  let products = [], orders = [], productPage = 1, orderPage = 1, ordersRef = null;

  /* ---------- Login ---------- */
  const loginFail = e => {
    console.error(e);
    $("login-error").textContent = /password|credential|user-not-found/.test(e.code || "") ? "Wrong email or password." : /popup-closed|cancelled/.test(e.code || "") ? "" : "Couldn’t log in: " + e.message;
  };
  $("auth-section").addEventListener("submit", e => {
    e.preventDefault(); $("login-error").textContent = "";
    if (!$("email").value || !$("password").value) { $("login-error").textContent = "Enter your email and password, or use Google."; return; }
    auth.signInWithEmailAndPassword($("email").value.trim(), $("password").value).catch(loginFail);
  });
  $("googleBtn").onclick = () => auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()).catch(loginFail);
  $("logoutBtn").onclick = () => auth.signOut();

  auth.onAuthStateChanged(user => {
    const ok = !!user && ALLOWED_UIDS.includes(user.uid);
    show($("auth-section"), !ok); show($("dashboard"), ok); show($("logoutBtn"), !!user);
    $("auth-status").textContent = ok ? user.email || "" : "";
    $("login-error").textContent = user && !ok ? `${user.email || "This account"} doesn’t have admin access.` : "";
    if (ok) { resetForm(); listenOrders(); loadProducts(); loadSite(); }
    else { if (ordersRef) { ordersRef.off(); ordersRef = null; } orders = []; $("orders-body").innerHTML = ""; }
  });

  function openTab(name) {
    document.querySelectorAll("[data-tab]").forEach(b => { const on = b.dataset.tab === name; b.setAttribute("aria-selected", on); show($("tab-" + b.dataset.tab), on); });
    scrollTo(0, 0);
  }
  document.querySelectorAll("[data-tab]").forEach(b => { b.onclick = () => openTab(b.dataset.tab); });

  function pager(el, total, page, go) {
    const pages = Math.ceil(total / PER_PAGE);
    el.innerHTML = pages < 2 ? "" : Array.from({ length: pages }, (_, i) => `<button type="button" class="btn sm" data-p="${i + 1}"${i + 1 === page ? ' aria-current="page"' : ""}>${i + 1}</button>`).join("");
    el.onclick = e => { const b = e.target.closest("[data-p]"); if (b) { go(Number(b.dataset.p)); scrollTo(0, 0); } };
  }
  const pageOf = (list, page) => list.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const lastPage = n => Math.max(1, Math.ceil(n / PER_PAGE));

  /* ---------- Orders ---------- */
  const STATUS = { pending_verification: "Receipt to check", pending: "Pending", shipped: "Shipped", completed: "Completed" };
  const statusOf = o => String(o.status || "pending").toLowerCase();
  const field = (o, k) => String(o[k] || o.customer?.[k] || "");

  // Orders can be created by anyone, so only trust receipt links that point at our own storage.
  function safeProofUrl(o) {
    const raw = o.paymentProofUrl || o.payment?.proofUrl || o.payment?.paymentProofUrl || o.payment?.paymentProof || o.proofUrl || "";
    try { const u = new URL(raw); return u.protocol === "https:" && ["firebasestorage.googleapis.com", "res.cloudinary.com"].includes(u.hostname) ? u.href : ""; } catch { return ""; }
  }
  const proofPath = o => (/^payment-proofs\/[\w.-]+$/.test(o.paymentProofPath || "") ? o.paymentProofPath : "");

  function listenOrders() {
    if (ordersRef) return;
    ordersRef = rtdb.ref("orders").limitToLast(500);
    ordersRef.on("value", snap => {
      orders = Object.entries(snap.val() || {}).map(([id, o]) => ({ ...(o || {}), id, at: Date.parse(o?.timestamp || o?.createdAt) || 0 })).sort((a, b) => b.at - a.at);
      const todo = orders.filter(o => ["pending", "pending_verification"].includes(statusOf(o))).length;
      $("todo").textContent = todo ? `(${todo} to do)` : "";
      renderOrders();
    }, e => { console.error(e); $("orders-status").textContent = "Orders couldn’t load. Check that this account has admin access in the Firebase rules."; });
  }

  function filteredOrders() {
    const q = $("orderSearch").value.toLowerCase().trim(), s = $("orderStatusFilter").value;
    return orders.filter(o => (!s || statusOf(o) === s) && (!q || [o.id, o.orderNumber, field(o, "name"), field(o, "email"), field(o, "phone"), field(o, "address")].join(" ").toLowerCase().includes(q)));
  }

  // The customer's browser sends the price, so flag any that differ from the shop.
  function priceWarnings(o) {
    return (Array.isArray(o.items) ? o.items : []).map(i => {
      const p = products.find(x => x.id === i.productId); if (!p) return "";
      const v = Store.variantsOf(p), m = v.find(x => x.label === i.size) || (v.length === 1 ? v[0] : null);
      return m && m.price !== Number(i.price) ? `${i.name}: ordered at ${money(i.price)}, shop price is now ${money(m.price)}` : "";
    }).filter(Boolean);
  }

  function renderOrders() {
    const list = filteredOrders();
    orderPage = Math.min(orderPage, lastPage(list.length));
    $("orders-status").textContent = `${list.length} order${list.length === 1 ? "" : "s"}`;
    $("orders-body").innerHTML = pageOf(list, orderPage).map(o => {
      const st = statusOf(o), tel = field(o, "phone").replace(/\D/g, ""), url = safeProofUrl(o), path = proofPath(o), warn = priceWarnings(o);
      const wa = tel.length === 8 ? "230" + tel : tel;
      return `<article class="order${st === "pending" || st === "pending_verification" ? " todo" : ""}">
        <div><b>${esc(o.orderNumber || o.id)}</b> <span class="muted">${o.at ? esc(new Date(o.at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })) : ""}</span>
          ${(Array.isArray(o.items) ? o.items : []).map(i => `<p>${esc(i.quantity || i.qty || 1)} × ${esc(i.displayName || i.name || i.title || "Item")}</p>`).join("")}
          <p><b>${money(o.total ?? o.totalAmount)}</b> ${esc([o.delivery?.label, o.payment?.label].filter(Boolean).join(", "))}</p>
          ${warn.map(w => `<p class="warn">${esc(w)}</p>`).join("")}</div>
        <div><p><b>${esc(field(o, "name"))}</b></p><p>${esc(field(o, "phone"))}</p><p>${esc(field(o, "email"))}</p><p>${esc(field(o, "address"))}</p></div>
        <div class="acts"><select data-status="${esc(o.id)}" aria-label="Status of order ${esc(o.orderNumber || o.id)}">${Object.entries(STATUS).map(([k, l]) => `<option value="${k}"${k === st ? " selected" : ""}>${l}</option>`).join("")}</select>
          ${url || path ? `<a class="btn sm primary" target="_blank" rel="noopener"${url ? ` href="${esc(url)}"` : ` data-proof="${esc(path)}"`}>View receipt</a>` : ""}
          ${wa ? `<a class="btn sm" target="_blank" rel="noopener" href="https://wa.me/${wa}?text=${encodeURIComponent(`Hi ${field(o, "name")}, about your order ${o.orderNumber || ""}: `)}">WhatsApp</a>` : ""}
          <button class="btn sm danger" type="button" data-del-order="${esc(o.id)}">Delete</button></div></article>`;
    }).join("") || '<div class="notice"><p>No orders here.</p></div>';
    pager($("orderPagination"), list.length, orderPage, n => { orderPage = n; renderOrders(); });
    document.querySelectorAll("[data-proof]").forEach(a => storage.ref(a.dataset.proof).getDownloadURL().then(u => { a.href = u; }).catch(() => { a.replaceWith("Receipt not found"); }));
  }
  $("orderSearch").addEventListener("input", () => { orderPage = 1; renderOrders(); });
  $("orderStatusFilter").addEventListener("change", () => { orderPage = 1; renderOrders(); });
  $("orders-body").addEventListener("change", async e => {
    const id = e.target.dataset.status; if (!id) return;
    try { await rtdb.ref("orders/" + id).update({ status: e.target.value, adminUpdatedAt: new Date().toISOString() }); toast("Status saved"); }
    catch (err) { toast("Status wasn’t saved: " + err.message); renderOrders(); }
  });
  $("orders-body").addEventListener("click", async e => {
    const id = e.target.dataset.delOrder; if (!id || !confirm("Delete this order for good?")) return;
    try { await rtdb.ref("orders/" + id).remove(); toast("Order deleted"); } catch (err) { toast("Couldn’t delete: " + err.message); }
  });

  $("exportCsvBtn").onclick = () => {
    // A leading apostrophe stops Excel running text that starts like a formula.
    const cell = v => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
    const rows = [["Order", "Date", "Name", "Phone", "Email", "Address", "Items", "Method", "Payment", "Subtotal", "Shipping", "Total", "Status"],
      ...filteredOrders().map(o => [o.orderNumber || o.id, o.at ? new Date(o.at).toISOString() : "", field(o, "name"), field(o, "phone"), field(o, "email"), field(o, "address"), (Array.isArray(o.items) ? o.items : []).map(i => `${i.quantity || i.qty || 1} x ${i.displayName || i.name}`).join("; "), o.delivery?.label, o.payment?.label, o.subtotal, o.shipping, o.total ?? o.totalAmount, STATUS[statusOf(o)] || o.status])];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + rows.map(r => r.map(cell).join(",")).join("\r\n")], { type: "text/csv" }));
    a.download = `orders-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  /* ---------- Products ---------- */
  function issuesOf(p) {
    const list = [], sizes = Array.isArray(p.sizes) ? p.sizes : [], d = Number(p.discountPrice) || 0;
    if (sizes.some(s => !(Number(s?.price) > 0))) list.push("An option has no price, so it’s hidden in the shop");
    if (!Store.brandOf(p)) list.push("Brand is missing or isn’t a brand name");
    if (d && !Store.priceInfo(p).sale) list.push("Sale price isn’t lower than the price");
    if (sizes.some(s => String(s?.label || "").length > 60)) list.push("An option name is very long");
    return list;
  }

  async function loadProducts() {
    $("product-count").textContent = "Loading products";
    try {
      const snap = await db.collection("products").get();
      products = snap.docs.map(d => ({ ...d.data(), id: d.id })).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      $("brandList").innerHTML = [...new Set([...Store.BRANDS.map(b => b[0]), ...products.map(Store.brandOf)])].filter(Boolean).sort().map(b => `<option value="${esc(b)}">`).join("");
      renderProducts(); renderOrders();
    } catch (e) { console.error(e); $("product-count").textContent = "Products couldn’t load: " + e.message; }
  }

  function renderProducts() {
    const f = $("filterCategory").value, q = $("productSearch").value.trim();
    let list = products.filter(p => f === "all" || (f === "_fix" ? issuesOf(p).length : f === "_out" ? Store.isOut(p) : f === "_hidden" ? !p.active : Store.categoryOf(p) === f));
    if (q) list = Store.searchProducts(list, q);
    productPage = Math.min(productPage, lastPage(list.length));
    $("product-count").textContent = `${list.length} product${list.length === 1 ? "" : "s"}`;
    $("tableBody").innerHTML = pageOf(list, productPage).map(p => {
      const out = Store.isOut(p);
      return `<div class="item${out ? " out" : ""}"><img src="${esc(Store.imagesOf(p)[0])}" alt="" loading="lazy">
        <div><b>${esc(p.name)}</b><div class="muted">${esc([Store.brandOf(p) || p.brand, p.category, out && "sold out", !p.active && "hidden"].filter(Boolean).join(", "))}</div><div>${Store.priceHTML(p)}</div>${issuesOf(p).map(i => `<div class="warn">${esc(i)}</div>`).join("")}</div>
        <div class="acts"><button class="btn sm" type="button" data-act="edit" data-id="${esc(p.id)}">Edit</button><button class="btn sm" type="button" data-act="stock" data-id="${esc(p.id)}">${out ? "Mark in stock" : "Mark sold out"}</button><button class="btn sm danger" type="button" data-act="delete" data-id="${esc(p.id)}">Delete</button></div></div>`;
    }).join("") || '<div class="notice"><p>No products here.</p></div>';
    pager($("productPagination"), list.length, productPage, n => { productPage = n; renderProducts(); });
  }
  ["productSearch", "filterCategory"].forEach(id => $(id).addEventListener("input", () => { productPage = 1; renderProducts(); }));
  $("refreshBtn").onclick = loadProducts;

  $("tableBody").addEventListener("click", async e => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const p = products.find(x => x.id === b.dataset.id), ref = db.collection("products").doc(p.id);
    try {
      if (b.dataset.act === "edit") editProduct(p);
      if (b.dataset.act === "stock") {
        const change = { stockStatus: Store.isOut(p) ? "in" : "out" };
        if (change.stockStatus === "in" && "stock" in p) change.stock = firebase.firestore.FieldValue.delete(); // An old count of 0 would keep it sold out.
        await ref.update(change);
        p.stockStatus = change.stockStatus; if (change.stock) delete p.stock;
        renderProducts(); toast(change.stockStatus === "in" ? "Marked in stock" : "Marked sold out");
      }
      if (b.dataset.act === "delete" && confirm(`Delete “${p.name}” for good?`)) {
        await ref.delete(); products = products.filter(x => x !== p); renderProducts(); toast("Product deleted");
      }
    } catch (err) { console.error(err); toast("That didn’t save: " + err.message); }
  });

  function addVariant(label = "", price = "") {
    const row = document.createElement("div"); row.className = "variant-row";
    row.innerHTML = `<input class="v-label" aria-label="Size or shade" placeholder="e.g. 100ml" value="${esc(label)}"><input class="v-price" aria-label="Price in rupees" type="number" min="0" step="any" placeholder="Price" value="${esc(price)}"><button type="button" class="btn sm">Remove</button>`;
    row.querySelector("button").onclick = () => row.remove();
    $("variantRows").appendChild(row);
    return row;
  }
  $("addVariantBtn").onclick = () => addVariant("", $("price").value).querySelector("input").focus();

  function resetForm() {
    $("productForm").reset(); $("docId").value = ""; $("variantRows").innerHTML = $("image-preview").innerHTML = "";
    $("form-title").textContent = "Add a product"; $("form-error").textContent = $("image-note").textContent = "";
  }
  $("resetBtn").onclick = resetForm;

  function editProduct(p) {
    resetForm();
    $("docId").value = p.id; $("form-title").textContent = "Edit " + p.name;
    $("name").value = p.name || ""; $("brand").value = Store.brandOf(p) || p.brand || ""; $("subcategory").value = p.subcategory || "";
    $("category").value = Store.categoryOf(p); $("description").value = p.description || ""; $("active").checked = !!p.active;
    $("price").value = p.basePrice || Store.priceInfo(p).base || ""; $("discountPrice").value = p.discountPrice || "";
    (p.sizes || []).filter(s => s?.label !== "Default" || p.sizes.length > 1).forEach(s => addVariant(s.label || "", s.price || ""));
    $("image-preview").innerHTML = Store.imagesOf(p).map(u => `<img src="${esc(u)}" alt="">`).join("");
    $("image-note").textContent = "Choosing new photos replaces the ones below.";
    openTab("edit");
  }

  // Phone photos are several megabytes. Shrinking them first keeps the shop fast.
  async function shrink(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
    try {
      const img = await createImageBitmap(file), k = Math.min(1, 1400 / Math.max(img.width, img.height));
      const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.85));
      return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
    } catch { return file; }
  }
  async function upload(original, folder) {
    const file = await shrink(original);
    const ref = storage.ref(`${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${file.name.replace(/[^\w.-]/g, "-").toLowerCase()}`);
    await ref.put(file, { contentType: file.type, cacheControl: "public,max-age=31536000" });
    return ref.getDownloadURL();
  }

  $("productForm").addEventListener("submit", async e => {
    e.preventDefault();
    const fail = m => { $("form-error").textContent = m; };
    fail("");
    const id = $("docId").value, base = Number($("price").value), sale = Number($("discountPrice").value) || null, files = [...$("images").files];
    const rows = [...document.querySelectorAll(".variant-row")].map(r => ({ label: r.querySelector(".v-label").value.trim(), price: Number(r.querySelector(".v-price").value) || 0 })).filter(v => v.label || v.price);
    if (rows.some(v => !v.label || v.price <= 0)) return fail("Every size or shade needs a name and a price above 0.");
    if (new Set(rows.map(v => v.label.toLowerCase())).size !== rows.length) return fail("Two options have the same name.");
    const sizes = rows.length ? rows : [{ label: "Default", price: base }];
    if (sale && sizes.some(v => sale >= v.price)) return fail("The sale price must be lower than the price of every option.");
    if (sale && new Set(sizes.map(v => v.price)).size > 1 && !confirm(`The sale price of ${money(sale)} will apply to every option, even the larger ones. Save anyway?`)) return;
    if (!id && !files.length) return fail("Add at least one photo.");

    const btn = $("saveBtn"); btn.disabled = true; btn.textContent = files.length ? "Uploading photos…" : "Saving…";
    try {
      const data = { name: $("name").value.trim(), brand: $("brand").value.trim(), category: $("category").value, subcategory: $("subcategory").value.trim(), description: $("description").value.trim(), basePrice: base, discountPrice: sale, sizes, active: $("active").checked, updatedAt: firebase.firestore.FieldValue.serverTimestamp() };
      if (!id) data.createdAt = firebase.firestore.FieldValue.serverTimestamp();
      if (files.length) { data.images = await Promise.all(files.map(f => upload(f, "products"))); data.imageURL = data.images[0]; }
      const col = db.collection("products");
      await (id ? col.doc(id) : col.doc()).set(data, { merge: true });
      localStorage.removeItem("bbb-catalogue-v1");
      toast("Product saved"); resetForm(); await loadProducts();
      if (id) openTab("products");
    } catch (err) { console.error(err); fail("The product wasn’t saved: " + err.message); }
    btn.disabled = false; btn.textContent = "Save product";
  });

  /* ---------- Homepage ---------- */
  const siteRef = db.collection("site").doc("home");
  async function loadSite() {
    try {
      const d = (await siteRef.get()).data() || {};
      $("site-heroTitle").value = d.heroTitle || ""; $("site-heroSubtitle").value = d.heroSubtitle || "";
      $("site-featuredCategory").value = d.featuredCategory || "perfume"; $("site-showFeatured").checked = !!d.showFeatured;
      $("site-banner-preview").innerHTML = d.bannerImage ? `<img src="${esc(d.bannerImage)}" alt="">` : "";
      $("site-gallery-preview").innerHTML = (d.gallery || []).map(u => `<img src="${esc(u)}" alt="">`).join("");
    } catch (e) { console.error(e); toast("Homepage settings couldn’t load."); }
  }
  $("siteForm").addEventListener("submit", async e => {
    e.preventDefault();
    const btn = $("site-save"); btn.disabled = true; btn.textContent = "Saving…";
    try {
      const data = { heroTitle: $("site-heroTitle").value.trim(), heroSubtitle: $("site-heroSubtitle").value.trim(), featuredCategory: $("site-featuredCategory").value, showFeatured: $("site-showFeatured").checked };
      if ($("site-banner").files[0]) data.bannerImage = await upload($("site-banner").files[0], "site/banner");
      if ($("site-gallery").files.length) data.gallery = await Promise.all([...$("site-gallery").files].map(f => upload(f, "site/gallery")));
      await siteRef.set(data, { merge: true });
      $("site-banner").value = $("site-gallery").value = ""; toast("Homepage saved"); loadSite();
    } catch (err) { console.error(err); toast("Homepage wasn’t saved: " + err.message); }
    btn.disabled = false; btn.textContent = "Save homepage";
  });
})();
