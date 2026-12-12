/* 造梦空间站 · 云端核心
 * 浏览器本地仅保存 Supabase 配置、Auth 会话与管理员短时会话。
 * 用户、硬币、会员、作品、视频、商品、订单、序列码均不以 localStorage 为数据源。
 * 部署前在 Supabase 执行一次 DreamCloud.schemaSQL；重复执行不会清空业务数据。
 */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const json = (key, fallback = null) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
  const save = (key, value) => localStorage.setItem(key, JSON.stringify(value));
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const config = {
    url: "https://vdszelnxkaotsedgahed.supabase.co",
    anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZkc3plbG54a2FvdHNlZGdhaGVkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwNDc5NTYsImV4cCI6MjExMjYyMzk1Nn0.GApCICVis6RvW-q04b3XEEYa9w0TFlTLTB5wztwL5o0"
};
  const state = {
    mode: config.url && config.anonKey ? "supabase" : "legacy",
    session: json("dm_cloud_session", null),
    legacyToken: localStorage.getItem("dm_token") || "",
    adminToken: sessionStorage.getItem("dm_admin_session") || "",
    user: null,
    works: [], products: [], videos: [], transactions: [], orders: [], searchUsers: [],
    plazaTab: "game", videoTab: "实况", meTab: "works", currentVideoId: "", generatedCodes: [], authAfter: null
  };
  let toastTimer;

  function toast(message, error = false) {
    const el = $("toast");
    if (!el) return;
    el.textContent = message;
    el.style.background = error ? "#c81e1e" : "#000";
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
  }
  function openModal(id) { $(id)?.classList.add("show"); }
  function closeModal(id) { $(id)?.classList.remove("show"); }
  function busy(button, value, text = "处理中…") {
    if (!button) return () => {};
    const old = button.textContent;
    button.disabled = value;
    button.textContent = value ? text : old;
    return () => { button.disabled = false; button.textContent = old; };
  }
  function normalizeUser(u) {
    if (!u) return null;
    const membership = u.membership || (u.vipType === "VIPZM" ? "coin" : "none");
    return {
      uid: u.uid, username: u.username || "", nickname: u.nickname || u.username || "玩家",
      avatarUrl: u.avatar_url || u.avatarUrl || "", bio: u.bio || "",
      coins: Number(u.coins ?? u.dreamCoins ?? 0), dreamCoins: Number(u.coins ?? u.dreamCoins ?? 0),
      membership, membershipExpiresAt: u.membership_expires_at || u.vipExpireAt || null,
      tags: Array.isArray(u.tags) ? u.tags : ["newbie"], lastCheckin: u.last_checkin || u.lastCheckin || ""
    };
  }
  function normalizeWork(w) {
    return { ...w, id: String(w.id), uid: w.uid, title: w.title || "未命名游戏", desc: w.desc || w.description || "",
      authorName: w.authorName || w.author_name || "创作者", avatarUrl: w.avatarUrl || w.avatar_url || "",
      version: w.version || "1.0.0", versionNote: w.versionNote || w.version_note || "", category: w.category || "2D",
      html: w.html || "", createdAt: w.createdAt || w.created_at || Date.now() };
  }
  function normalizeProduct(p) {
    return { ...p, id: String(p.id), uid: p.uid, name: p.name || "商品", desc: p.desc || p.description || "",
      sellerName: p.sellerName || p.seller_name || "卖家", coverUrl: p.coverUrl || p.cover_url || "",
      price: Number(p.price || 0), sales: Number(p.sales || 0), createdAt: p.createdAt || p.created_at || Date.now() };
  }
  function normalizeVideo(v) {
    return { ...v, id: String(v.id), uid: v.uid, title: v.title || "视频", desc: v.desc || v.description || "",
      authorName: v.authorName || v.author_name || "作者", coverUrl: v.coverUrl || v.cover_url || "",
      category: v.category || ((v.tags || [])[0]) || "实况", url: v.url || "", coins: Number(v.coins || 0),
      likedBy: v.likedBy || v.liked_by || [], favedBy: v.favedBy || v.faved_by || [], comments: v.comments || [],
      createdAt: v.createdAt || v.created_at || Date.now() };
  }

  async function legacy(path, options = {}) {
    const response = await fetch(path, { ...options, headers: {
      "Content-Type": "application/json", "x-token": state.legacyToken, ...(options.headers || {})
    }});
    const data = await response.json().catch(() => ({ error: "服务端返回格式错误" }));
    if (!response.ok) throw new Error(data.error || `请求失败（${response.status}）`);
    return data;
  }
  async function refreshSession() {
    const s = state.session;
    if (state.mode !== "supabase" || !s?.refresh_token) return;
    if (s.expires_at && s.expires_at * 1000 > Date.now() + 30000) return;
    const response = await fetch(`${config.url}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST", headers: { apikey: config.anonKey, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: s.refresh_token })
    });
    const data = await response.json();
    if (!response.ok) { state.session = null; localStorage.removeItem("dm_cloud_session"); throw new Error(data.error_description || "登录已过期，请重新登录"); }
    state.session = { ...data, expires_at: Math.floor(Date.now() / 1000) + Number(data.expires_in || 3600) };
    save("dm_cloud_session", state.session);
  }
  async function supabase(path, options = {}, auth = true) {
    if (auth) await refreshSession();
    const access = state.session?.access_token || config.anonKey;
    const response = await fetch(config.url + path, { ...options, headers: {
      apikey: config.anonKey, Authorization: `Bearer ${access}`,
      ...(options.body && !(options.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {})
    }});
    const text = await response.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    if (!response.ok) throw new Error(data?.msg || data?.message || data?.error_description || data?.error || `云端请求失败（${response.status}）`);
    return data;
  }
  const rpc = (name, args = {}) => supabase(`/rest/v1/rpc/${name}`, { method: "POST", body: JSON.stringify(args) });
  async function accountEmail(username) {
    const normalized = username.trim().toLowerCase();
    let digest = "";
    if (globalThis.crypto?.subtle) {
      const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalized));
      digest = Array.from(new Uint8Array(bytes)).map(b => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
    } else {
      let a = 2166136261, b = 2246822519;
      for (const ch of normalized) { a = Math.imul(a ^ ch.codePointAt(0), 16777619); b = Math.imul(b ^ ch.codePointAt(0), 3266489917); }
      digest = (a >>> 0).toString(16).padStart(8, "0") + (b >>> 0).toString(16).padStart(8, "0");
    }
    return `u-${digest}@users.dream-space-station.app`;
  }
  function setCloudSession(data) {
    if (!data?.access_token) throw new Error("未获得云端会话，请在 Supabase Auth 关闭邮箱确认");
    state.session = { ...data, expires_at: Math.floor(Date.now() / 1000) + Number(data.expires_in || 3600) };
    save("dm_cloud_session", state.session);
  }

  const Cloud = {
    get mode() { return state.mode; },
    get isCloud() { return state.mode === "supabase"; },
    get user() { return state.user; },
    get schemaSQL() { return SCHEMA_SQL; },
    async login(username, password) {
      if (this.isCloud) {
        const email = await accountEmail(username);
        const data = await supabase("/auth/v1/token?grant_type=password", { method: "POST", body: JSON.stringify({ email, password }) }, false);
        setCloudSession(data);
      } else {
        const data = await legacy("/api/login", { method: "POST", body: JSON.stringify({ username, password }) });
        state.legacyToken = data.token; localStorage.setItem("dm_token", data.token);
        state.user = normalizeUser(data.user);
      }
      await this.profile();
    },
    async register(username, password) {
      if (this.isCloud) {
        const email = await accountEmail(username);
        const data = await supabase("/auth/v1/signup", { method: "POST", body: JSON.stringify({ email, password, data: { username, nickname: username } }) }, false);
        setCloudSession(data);
        await rpc("ensure_profile", { p_username: username });
      } else {
        const data = await legacy("/api/register", { method: "POST", body: JSON.stringify({ username, password, password2: password }) });
        state.legacyToken = data.token; localStorage.setItem("dm_token", data.token);
        state.user = normalizeUser(data.user);
      }
      await this.profile();
    },
    async profile() {
      if (this.isCloud) {
        if (!state.session?.user?.id) return null;
        const rows = await supabase(`/rest/v1/profiles?uid=eq.${encodeURIComponent(state.session.user.id)}&select=*&limit=1`);
        if (!rows.length) {
          const username = state.session.user.user_metadata?.username || `玩家_${state.session.user.id.slice(0, 6)}`;
          await rpc("ensure_profile", { p_username: username });
          return this.profile();
        }
        state.user = normalizeUser(rows[0]);
        state.transactions = await supabase(`/rest/v1/transactions?uid=eq.${state.user.uid}&select=*&order=created_at.desc&limit=50`);
      } else {
        if (!state.legacyToken) return null;
        const data = await legacy("/api/user/profile");
        state.user = normalizeUser(data.user);
        state.transactions = (data.txs || []).filter(t => t.cur === "coins");
      }
      syncUI();
      return state.user;
    },
    async logout() {
      if (this.isCloud && state.session?.access_token) await supabase("/auth/v1/logout", { method: "POST" }).catch(() => {});
      else if (state.legacyToken) await legacy("/api/logout", { method: "POST", body: "{}" }).catch(() => {});
      state.session = null; state.user = null; state.legacyToken = ""; state.adminToken = "";
      localStorage.removeItem("dm_cloud_session"); localStorage.removeItem("dm_token"); sessionStorage.removeItem("dm_admin_session");
    },
    async listWorks() {
      const list = this.isCloud ? await supabase("/rest/v1/works_public?select=*&order=created_at.desc&limit=500") : (await legacy("/api/works")).list;
      state.works = (list || []).map(normalizeWork); return state.works;
    },
    async listProducts() {
      const list = this.isCloud ? await supabase("/rest/v1/product_public?select=*&order=created_at.desc&limit=500") : (await legacy("/api/products")).list;
      state.products = (list || []).map(normalizeProduct); return state.products;
    },
    async listVideos() {
      const list = this.isCloud ? await supabase("/rest/v1/videos?select=*&order=created_at.desc&limit=500") : (await legacy("/api/videos")).list;
      state.videos = (list || []).map(normalizeVideo); return state.videos;
    },
    async listOrders() {
      if (!state.user) return [];
      if (this.isCloud) {
        const rows = await supabase(`/rest/v1/orders?buyer_uid=eq.${state.user.uid}&select=*&order=created_at.desc&limit=200`);
        state.orders = rows.map(o => ({ ...o, productId: o.product_id, productName: o.product_name, price: o.price, time: o.created_at }));
      } else state.orders = (await legacy("/api/orders")).list || [];
      return state.orders;
    },
    async publishWork(data) {
      if (this.isCloud) return rpc("publish_work", { p_data: data });
      const result = await legacy("/api/works", { method: "POST", body: JSON.stringify({ title: data.title, desc: data.desc, html: data.html, price: "免费试玩" }) });
      return result.work;
    },
    async deleteWork(id) {
      if (this.isCloud) await rpc("delete_work", { p_work_id: id });
      else await legacy(`/api/works/${id}`, { method: "DELETE" });
    },
    async publishProduct(data) {
      if (!this.isCloud) throw new Error("隐藏内容商品必须启用 Supabase，旧接口不会保存隐藏字段");
      return rpc("publish_product", { p_data: data });
    },
    async buyProduct(id) {
      if (this.isCloud) return rpc("buy_product", { p_product_id: id });
      return legacy(`/api/products/${id}/buy`, { method: "POST", body: "{}" });
    },
    async productContent(id) {
      if (this.isCloud) return rpc("product_content", { p_product_id: id });
      throw new Error("旧接口没有购买后隐藏内容字段，请配置 Supabase");
    },
    async publishVideo(data) {
      if (this.isCloud) return rpc("publish_video", { p_data: data });
      return legacy("/api/videos", { method: "POST", body: JSON.stringify({ title: data.title, desc: data.desc, tags: data.category, url: data.url }) });
    },
    async videoAction(id, action, payload = {}) {
      if (this.isCloud) {
        const args = { p_video_id: id };
        if (action === "coin") args.p_amount = Number(payload.p_amount ?? payload.amount);
        if (action === "comment") args.p_text = String(payload.p_text ?? payload.text ?? "");
        return rpc(`video_${action}`, args);
      }
      const paths = { like: "like", fav: "fav", coin: "coin", comment: "comment" };
      const body = action === "coin" ? { amount: Number(payload.p_amount ?? payload.amount) } : action === "comment" ? { text: String(payload.p_text ?? payload.text ?? "") } : {};
      return legacy(`/api/videos/${id}/${paths[action]}`, { method: "POST", body: JSON.stringify(body) });
    },
    async redeem(code) {
      if (this.isCloud) return rpc("redeem_code", { p_code: code });
      return legacy("/api/redeem", { method: "POST", body: JSON.stringify({ code }) });
    },
    async checkin() {
      if (this.isCloud) return rpc("check_in");
      return legacy("/api/checkin", { method: "POST", body: "{}" });
    },
    async tip(toUid, amount) {
      if (this.isCloud) return rpc("tip_coins", { p_to_uid: toUid, p_amount: amount });
      return legacy("/api/tip", { method: "POST", body: JSON.stringify({ toUid, amount }) });
    },
    async adminLogin(password) {
      if (!this.isCloud) throw new Error("新版管理员通道需要 Supabase；旧服务端管理口令不会被前端复用");
      const token = await rpc("admin_login", { p_password: password });
      state.adminToken = token; sessionStorage.setItem("dm_admin_session", token); return token;
    },
    async generateCodes(data) {
      if (!this.isCloud) throw new Error("新版序列码生成需要 Supabase");
      return rpc("admin_generate_codes", { p_token: state.adminToken, ...data });
    },
    async adminCards() {
      if (!this.isCloud) throw new Error("新版序列码库存需要 Supabase");
      return rpc("admin_cards", { p_token: state.adminToken });
    },
    async searchUsers() {
      if (!this.isCloud) return [];
      state.searchUsers = await supabase("/rest/v1/public_profiles?select=*&limit=500"); return state.searchUsers;
    },
    async upload(file, bucket) {
      if (!this.isCloud) throw new Error("文件上传需要 Supabase Storage");
      if (!state.user) throw new Error("请先登录");
      const ext = (file.name.split(".").pop() || "bin").replace(/[^a-zA-Z0-9]/g, "").slice(0, 8);
      const path = `${state.user.uid}/${crypto.randomUUID()}.${ext}`;
      await supabase(`/storage/v1/object/${bucket}/${path}`, { method: "POST", body: file, headers: { "Content-Type": file.type || "application/octet-stream", "x-upsert": "false" } });
      return `${config.url}/storage/v1/object/public/${bucket}/${path}`;
    }
  };
  window.DreamCloud = Cloud;

  function membershipName(u = state.user) {
    if (!u) return "未登录";
    if (u.membership === "permanent") return "永久大会员";
    if (u.membership === "coin") return "硬币大会员";
    return "普通用户";
  }
  const TAGS = { official: ["官方", "official"], certified: ["官方认证", "certified"], popular: ["万粉大作者", "popular"], developer: ["游戏开发者", "developer"], newbie: ["新手", "newbie"] };
  function tagsHTML(tags) { return (tags || []).map(t => `<span class="tag ${TAGS[t]?.[1] || "newbie"}">${esc(TAGS[t]?.[0] || t)}</span>`).join(""); }
  function coverHTML(item, video = false) {
    const url = item.avatarUrl || item.coverUrl;
    return url ? `<img class="cover${video ? " video" : ""}" src="${esc(url)}" alt="${esc(item.title || item.name)}" loading="lazy">` : `<div class="cover-placeholder${video ? " video" : ""}">${video ? "▶" : "◇"}</div>`;
  }
  function workCard(w) {
    return `<article class="card work-card" onclick="Studio.openWork('${esc(w.id)}')">${coverHTML(w)}<div class="card-body"><h3>${esc(w.title)}</h3><p>${esc(w.desc || "暂无简介")}</p><div class="meta"><span class="tag">${esc(w.category)} 游戏</span><span>${esc(w.authorName)}</span><span>v${esc(w.version)}</span></div></div></article>`;
  }
  function productCard(p) {
    return `<article class="card"><div onclick="openProduct('${esc(p.id)}')">${p.coverUrl ? `<img class="cover video" src="${esc(p.coverUrl)}" alt="${esc(p.name)}" loading="lazy">` : `<div class="cover-placeholder video">□</div>`}<div class="card-body"><h3>${esc(p.name)}</h3><p>${esc(p.desc)}</p><div class="meta"><span>${esc(p.sellerName)}</span><span>已售 ${p.sales}</span></div></div></div><div style="padding:0 16px 16px"><button class="btn primary block" onclick="openProduct('${esc(p.id)}')">${p.price} 硬币 · 查看</button></div></article>`;
  }
  function videoCard(v) {
    return `<article class="card work-card" onclick="openVideo('${esc(v.id)}')">${coverHTML(v, true)}<div class="card-body"><h3>${esc(v.title)}</h3><div class="meta"><span class="tag">${esc(v.category)}</span><span>${esc(v.authorName)}</span><span>点赞 ${v.likedBy.length}</span></div></div></article>`;
  }
  function empty(text) { return `<div class="empty">${esc(text)}</div>`; }
  function renderHome() {
    $("homeCount").textContent = state.works.length;
    $("homeGrid").innerHTML = state.works.length ? state.works.slice(0, 8).map(workCard).join("") : empty("还没有游戏，成为第一位创作者吧。");
    $("homeVideos").innerHTML = state.videos.length ? state.videos.slice(0, 4).map(videoCard).join("") : empty("暂无视频。主页只展示封面，不会自动播放。");
  }
  function setPlazaTab(tab) {
    state.plazaTab = tab;
    document.querySelectorAll("#plazaTabs [data-tab]").forEach(el => el.classList.toggle("on", el.dataset.tab === tab));
    $("videoTabs").classList.toggle("hidden", tab !== "video");
    renderPlaza();
  }
  function setVideoTab(tab) {
    state.videoTab = tab;
    document.querySelectorAll("[data-video-tab]").forEach(el => el.classList.toggle("on", el.dataset.videoTab === tab));
    renderPlaza();
  }
  function renderPlaza() {
    let html = "";
    if (state.plazaTab === "game") html = state.works.length ? state.works.map(workCard).join("") : empty("广场还没有游戏作品。");
    if (state.plazaTab === "product") html = state.products.length ? state.products.map(productCard).join("") : empty("商城还没有商品。");
    if (state.plazaTab === "video") {
      const list = state.videos.filter(v => v.category === state.videoTab);
      html = list.length ? list.map(videoCard).join("") : empty(`暂无${state.videoTab}视频。`);
    }
    $("plazaGrid").innerHTML = html;
  }
  function plazaPublish() {
    needAuth(() => {
      if (state.plazaTab === "game") return openStudio();
      if (state.plazaTab === "product") { $("productPublishError").textContent = ""; return openModal("publishProductModal"); }
      $("videoPublishError").textContent = ""; openModal("publishVideoModal");
    });
  }
  async function loadAll() {
    const results = await Promise.allSettled([Cloud.listWorks(), Cloud.listProducts(), Cloud.listVideos()]);
    const failed = results.find(r => r.status === "rejected");
    if (failed) toast(failed.reason.message, true);
    renderHome(); renderPlaza();
    if (state.user) renderMe();
  }
  function goPage(page) {
    const map = { home: "pgHome", search: "pgSearch", studio: "pgStudio", plaza: "pgPlaza", wallet: "pgWallet", me: "pgMe", video: "pgVideo" };
    if (!map[page]) return;
    Object.values(map).forEach(id => $(id)?.classList.remove("show"));
    $(map[page]).classList.add("show");
    document.querySelectorAll("[data-nav]").forEach(el => el.classList.toggle("on", el.dataset.nav === page));
    if (page === "home" || page === "plaza") loadAll();
    if (page === "wallet") refreshWallet();
    if (page === "me") Cloud.listOrders().then(renderMe).catch(e => toast(e.message, true));
    window.scrollTo(0, 0);
  }
  function openStudio() { goPage("studio"); Studio.init(); }
  function needAuth(callback) {
    if (state.user) return callback();
    state.authAfter = callback; openModal("authModal");
  }
  function authTab(index) {
    $("loginTab").classList.toggle("on", index === 0); $("registerTab").classList.toggle("on", index === 1);
    $("loginForm").hidden = index !== 0; $("registerForm").hidden = index !== 1; $("authError").textContent = "";
  }
  async function finishAuth(task) {
    $("authError").textContent = "";
    try {
      await task(); closeModal("authModal"); toast(`欢迎，${state.user.nickname}`);
      await loadAll(); syncUI();
      if (state.authAfter) { const callback = state.authAfter; state.authAfter = null; callback(); }
    } catch (e) { $("authError").textContent = e.message; }
  }
  function doLogin() {
    const username = $("loginUser").value.trim(), password = $("loginPassword").value;
    if (!username || !password) return $("authError").textContent = "请输入账号和密码";
    finishAuth(() => Cloud.login(username, password));
  }
  function doRegister() {
    const username = $("registerUser").value.trim(), password = $("registerPassword").value, password2 = $("registerPassword2").value;
    if (!/^[A-Za-z0-9_\u4e00-\u9fa5]{3,16}$/.test(username)) return $("authError").textContent = "账号格式不符合要求";
    if (password.length < 6) return $("authError").textContent = "密码至少 6 位";
    if (password !== password2) return $("authError").textContent = "两次密码不一致";
    finishAuth(() => Cloud.register(username, password));
  }
  async function doLogout() { await Cloud.logout(); state.orders = []; syncUI(); goPage("home"); toast("已退出登录"); }
  function syncUI() {
    const u = state.user;
    $("profileName").textContent = u ? u.nickname : "未登录";
    $("profileUid").textContent = u ? `UID · ${u.uid}` : "点击登录或注册";
    $("profileTags").innerHTML = u ? tagsHTML(u.tags) : "";
    $("logoutBtn").classList.toggle("hidden", !u);
    $("profileAvatar").textContent = u ? u.nickname.slice(0, 1) : "梦";
    $("walletCoins").textContent = u ? u.coins : "--";
    $("walletVip").textContent = membershipName();
    $("walletVipExpiry").textContent = !u ? "所有付费项目仅支持序列码兑换。" : u.membership === "permanent" ? "永久有效 · 每日签到最多 200 硬币" : u.membership === "coin" ? `有效期至 ${new Date(u.membershipExpiresAt).toLocaleDateString()} · 每日签到 100 硬币` : "普通签到每日 10 硬币";
    renderWallet(); renderMe();
  }
  async function refreshWallet() { if (state.user) await Cloud.profile().catch(e => toast(e.message, true)); else syncUI(); }
  function renderWallet() {
    const list = state.transactions || [];
    $("transactionList").innerHTML = state.user ? (list.length ? list.map(t => `<div class="card pad" style="margin-bottom:10px;display:flex;gap:12px;align-items:center"><div style="flex:1"><b>${esc(t.note || t.kind)}</b><p class="hint">${esc(new Date(t.created_at || t.time || Date.now()).toLocaleString())}</p></div><strong>${Number(t.delta) >= 0 ? "+" : ""}${Number(t.delta) || 0} 硬币</strong></div>`).join("") : empty("暂无硬币账单。")) : empty("登录后查看硬币与账单。");
  }
  function setMeTab(tab) {
    state.meTab = tab;
    document.querySelectorAll("[data-me-tab]").forEach(el => el.classList.toggle("on", el.dataset.meTab === tab));
    renderMe();
  }
  function renderMe() {
    if (!$("meGrid")) return;
    if (!state.user) { $("meGrid").innerHTML = empty("登录后查看个人数据。"); return; }
    let list = [], html = "";
    if (state.meTab === "works") { list = state.works.filter(w => w.uid === state.user.uid); html = list.map(workCard).join(""); }
    if (state.meTab === "products") { list = state.products.filter(p => p.uid === state.user.uid); html = list.map(productCard).join(""); }
    if (state.meTab === "orders") html = state.orders.map(o => `<article class="card pad"><h3>${esc(o.productName || o.product_name)}</h3><p class="hint">${esc(new Date(o.time || o.created_at).toLocaleString())} · ${o.price} 硬币</p><button class="btn block" style="margin-top:14px" onclick="openProduct('${esc(o.productId || o.product_id)}')">查看已购内容</button></article>`).join("");
    $("meGrid").innerHTML = html || empty(state.meTab === "orders" ? "暂无已购记录。" : "这里还没有内容。");
  }
  async function doSearch() {
    const q = $("searchInput").value.trim().toLowerCase();
    if (!q) return $("searchResults").innerHTML = empty("请输入关键词。");
    $("searchResults").innerHTML = empty("搜索中…");
    try {
      if (Cloud.isCloud) { await Promise.all([Cloud.listWorks(), Cloud.listProducts(), Cloud.searchUsers()]); }
      else {
        const d = await legacy(`/api/search?q=${encodeURIComponent(q)}`);
        state.searchUsers = d.users || [];
        const gameIds = new Set((d.games || []).filter(g => g.type === "游戏").map(g => String(g.id)));
        const productIds = new Set((d.products || []).map(p => String(p.id)));
        await Promise.all([Cloud.listWorks(), Cloud.listProducts()]);
        state.works = state.works.filter(w => gameIds.has(w.id)); state.products = state.products.filter(p => productIds.has(p.id));
      }
      const hit = (...values) => values.some(v => String(v || "").toLowerCase().includes(q));
      const games = state.works.filter(w => hit(w.title, w.desc, w.authorName));
      const users = state.searchUsers.filter(u => hit(u.username, u.nickname, u.uid));
      const products = state.products.filter(p => hit(p.name, p.desc, p.sellerName));
      $("searchResults").innerHTML = `<div class="section-head"><h2>游戏 · ${games.length}</h2></div><div class="grid">${games.map(workCard).join("") || empty("没有匹配游戏")}</div><div class="section-head"><h2>用户 · ${users.length}</h2></div><div class="grid">${users.map(u => `<article class="card pad"><h3>${esc(u.nickname)}</h3><p class="hint">@${esc(u.username)}</p><div class="profile-tags">${tagsHTML(u.tags)}</div><p class="uid">UID · ${esc(u.uid)}</p></article>`).join("") || empty("没有匹配用户")}</div><div class="section-head"><h2>商品 · ${products.length}</h2></div><div class="grid">${products.map(productCard).join("") || empty("没有匹配商品")}</div>`;
    } catch (e) { $("searchResults").innerHTML = empty(e.message); }
  }
  async function openProduct(id) {
    const p = state.products.find(x => x.id === String(id));
    if (!p) return toast("商品不存在", true);
    const owned = state.user && (state.user.uid === p.uid || state.orders.some(o => String(o.productId || o.product_id) === p.id));
    $("detailContent").innerHTML = `<div class="modal-head"><h2>${esc(p.name)}</h2><div class="sp"></div><button class="close" onclick="closeModal('detailModal')">×</button></div>${p.coverUrl ? `<img src="${esc(p.coverUrl)}" alt="" style="width:100%;max-height:320px;object-fit:cover;border-radius:18px">` : ""}<p style="line-height:1.8;margin:18px 0">${esc(p.desc)}</p><div class="meta"><span>${esc(p.sellerName)}</span><span>已售 ${p.sales}</span><span class="tag">${p.price} 硬币</span></div><div id="productSecretArea" style="margin-top:18px">${owned ? `<button class="btn block" onclick="unlockProduct('${p.id}')">查看 / 下载已购内容</button>` : `<button class="btn primary block" onclick="buyProduct('${p.id}')">使用 ${p.price} 硬币购买</button>`}</div><p class="hint" style="margin-top:12px">隐藏内容由云端事务校验购买记录后返回，商品公开列表不包含该字段。</p>`;
    openModal("detailModal");
  }
  async function buyProduct(id) {
    if (!state.user) return needAuth(() => buyProduct(id));
    const p = state.products.find(x => x.id === String(id)); if (!p) return;
    if (!confirm(`确认以 ${p.price} 硬币购买「${p.name}」？`)) return;
    try { const result = await Cloud.buyProduct(id); toast(result.msg || "购买成功"); await Promise.all([Cloud.profile(), Cloud.listProducts(), Cloud.listOrders()]); renderPlaza(); openProduct(id); await unlockProduct(id); }
    catch (e) { toast(e.message, true); }
  }
  async function unlockProduct(id) {
    try {
      const data = await Cloud.productContent(id);
      const content = data.hidden_content ?? data.content ?? "";
      const url = data.hidden_url ?? data.download_url ?? "";
      $("productSecretArea").innerHTML = `<div class="product-secret">${esc(content || "卖家未填写文本内容")}</div>${url ? `<a class="btn primary block" style="display:block;text-align:center;text-decoration:none;margin-top:12px" href="${esc(url)}" target="_blank" rel="noopener">打开下载地址</a>` : ""}<button class="btn block" style="margin-top:10px" onclick="downloadSecret('${esc(id)}')">下载隐藏内容为文本</button>`;
      if (!window.__secretStore) window.__secretStore = {};
      window.__secretStore[id] = content;
    } catch (e) { toast(e.message, true); }
  }
  function downloadSecret(id) {
    const blob = new Blob([window.__secretStore?.[id] || ""], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `已购内容-${id}.txt`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async function submitProduct() {
    const name = $("productName").value.trim(), desc = $("productDesc").value.trim(), secret = $("productSecret").value.trim();
    const price = Math.floor(Number($("productPrice").value)), file = $("productCover").files[0];
    if (!name || !desc || !secret || !file || !(price > 0)) return $("productPublishError").textContent = "封面、名字、介绍、价格和隐藏内容均为必填";
    const done = busy($("publishProductModal").querySelector(".btn.primary"), true, "上架中…");
    try {
      const coverUrl = await Cloud.upload(file, "product-covers");
      await Cloud.publishProduct({ name, desc, price, cover_url: coverUrl, hidden_content: secret, hidden_url: secret.match(/https?:\/\/\S+/)?.[0] || "" });
      closeModal("publishProductModal"); ["productName","productDesc","productSecret","productPrice"].forEach(id => $(id).value = ""); $("productCover").value = "";
      await Cloud.listProducts(); setPlazaTab("product"); toast("商品已上架");
    } catch (e) { $("productPublishError").textContent = e.message; } finally { done(); }
  }
  function openRedeem() { $("redeemCode").value = ""; $("redeemResult").textContent = ""; openModal("redeemModal"); }
  async function doRedeem() {
    const code = $("redeemCode").value.trim(); if (!code) return;
    $("redeemResult").textContent = "云端核销中…";
    try { const result = await Cloud.redeem(code); $("redeemResult").style.color = "#0a0a0a"; $("redeemResult").textContent = result.msg || result.message || "兑换成功"; await Cloud.profile(); setTimeout(() => closeModal("redeemModal"), 900); }
    catch (e) { $("redeemResult").style.color = "#c81e1e"; $("redeemResult").textContent = e.message; }
  }
  async function doCheckin() {
    try { const result = await Cloud.checkin(); toast(result.msg || result.message || "签到成功"); await Cloud.profile(); }
    catch (e) { toast(e.message, true); }
  }
  async function doTip(uid, name) {
    if (!state.user) return needAuth(() => doTip(uid, name));
    const amount = Math.floor(Number(prompt(`打赏创作者「${name}」的硬币数量：`, "10")));
    if (!(amount > 0)) return;
    try { const result = await Cloud.tip(uid, amount); toast(result.msg || "打赏成功"); await Cloud.profile(); }
    catch (e) { toast(e.message, true); }
  }
  async function openVideo(id) {
    let video = state.videos.find(v => v.id === String(id));
    if (!video) { await Cloud.listVideos(); video = state.videos.find(v => v.id === String(id)); }
    if (!video) return toast("视频不存在", true);
    state.currentVideoId = video.id; goPage("video");
    const player = $("videoPlayer"); player.pause(); player.src = video.url; player.poster = video.coverUrl || ""; player.load();
    $("videoTitle").textContent = video.title; $("videoDesc").textContent = video.desc || "暂无简介";
    $("videoMeta").innerHTML = `<span class="tag">${esc(video.category)}</span><span>${esc(video.authorName)}</span><span>${esc(new Date(video.createdAt).toLocaleString())}</span>`;
    const uid = state.user?.uid;
    $("videoLikeBtn").textContent = `${video.likedBy.includes(uid) ? "已点赞" : "点赞"} ${video.likedBy.length}`;
    $("videoFavBtn").textContent = `${video.favedBy.includes(uid) ? "已收藏" : "收藏"} ${video.favedBy.length}`;
    $("videoComments").innerHTML = video.comments.length ? video.comments.map(c => `<div class="comment"><b>${esc(c.name)}</b><span class="muted"> · ${esc(new Date(c.time).toLocaleString())}</span><br>${esc(c.text)}</div>`).join("") : empty("还没有留言。");
    $("relatedVideos").innerHTML = state.videos.filter(v => v.id !== video.id && v.category === video.category).slice(0, 6).map(videoCard).join("") || empty("暂无同类视频");
  }
  async function videoAction(action) {
    const id = state.currentVideoId; if (!id) return;
    if (!state.user) return needAuth(() => videoAction(action));
    try {
      const payload = {};
      if (action === "coin") {
        const amount = Math.floor(Number(prompt("投币数量：", "10")) || 0);
        if (!(amount > 0)) throw new Error("投币数量必须为正整数");
        payload.p_amount = amount;
      }
      if (action === "comment") { const text = $("videoCommentInput").value.trim(); if (!text) return; payload.p_text = text; }
      await Cloud.videoAction(id, action, payload); if (action === "comment") $("videoCommentInput").value = "";
      await Cloud.listVideos(); await Cloud.profile(); await openVideo(id); toast(action === "comment" ? "留言成功" : "操作成功");
    } catch (e) { toast(e.message, true); }
  }
  function openAdmin() {
    if (state.adminToken) { openModal("adminPanel"); loadAdminCards(); }
    else { $("adminPassword").value = ""; $("adminError").textContent = ""; openModal("adminModal"); }
  }
  async function verifyAdmin() {
    try { await Cloud.adminLogin($("adminPassword").value); closeModal("adminModal"); openModal("adminPanel"); loadAdminCards(); }
    catch (e) { $("adminError").textContent = e.message; }
  }
  async function generateCodes() {
    try {
      const type = $("codeType").value, amount = Math.floor(Number($("codeAmount").value) || 0), count = Math.floor(Number($("codeCount").value) || 1), maxUses = Math.floor(Number($("codeUses").value) || 1);
      if (type === "coins" && amount <= 0) throw new Error("硬币面额必须为正整数");
      if (type.startsWith("tag_") && (maxUses < 1 || maxUses > 20)) throw new Error("标签码每码最多 20 个使用名额");
      const codes = await Cloud.generateCodes({ p_kind: type, p_amount: amount, p_count: count, p_max_uses: maxUses });
      state.generatedCodes = codes; $("generatedCodes").textContent = codes.join("\n"); $("generatedCodes").classList.remove("hidden"); loadAdminCards();
    } catch (e) { toast(e.message, true); }
  }
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); }
    catch { const area = document.createElement("textarea"); area.value = text; document.body.appendChild(area); area.select(); document.execCommand("copy"); area.remove(); }
    toast("已复制");
  }
  function copyGeneratedCodes() { if (state.generatedCodes.length) copyText(state.generatedCodes.join("\n")); }
  async function loadAdminCards() {
    $("adminCards").innerHTML = "读取中…";
    try {
      const d = await Cloud.adminCards();
      const stats = Array.isArray(d.stats) ? d.stats : Object.entries(d.stats || {}).map(([kind, s]) => ({ kind, ...s }));
      $("adminCards").innerHTML = `<p class="hint">序列码总数 ${d.totalCards ?? d.total_cards ?? 0}</p>` + stats.map(s => `<div class="stats-row"><span>${esc(s.kind)}</span><span>剩余 ${s.left} / 已核销 ${s.used} / 总数 ${s.total}</span></div>`).join("") + (d.usedList || d.used_list || []).map(c => `<div class="stats-row"><span>${esc(c.code)}</span><span>${esc(c.usedBy || c.used_by)}</span></div>`).join("");
    } catch (e) { $("adminCards").innerHTML = `<p class="error">${esc(e.message)}</p>`; }
  }
  function openCloudConfig() {
    $("cloudUrl").value = config.url; $("cloudKey").value = config.anonKey; $("cloudError").textContent = ""; openModal("cloudModal");
  }
  function saveCloudConfig() {
    const url = $("cloudUrl").value.trim().replace(/\/$/, ""), key = $("cloudKey").value.trim();
    if (url && !/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)) return $("cloudError").textContent = "请输入有效的 Supabase Project URL";
    if (key && key.length < 20) return $("cloudError").textContent = "anon key 格式不完整";
    if (url && !key || !url && key) return $("cloudError").textContent = "URL 与 anon key 必须同时填写或同时留空";
    localStorage.setItem("dm_cloud_url", url); localStorage.setItem("dm_cloud_anon", key); location.reload();
  }
  function copyCloudSchema() { copyText(SCHEMA_SQL); }

  Object.assign(window, { $, esc, toast, openModal, closeModal, goPage, openStudio, needAuth, authTab, doLogin, doRegister, doLogout,
    setPlazaTab, setVideoTab, plazaPublish, doSearch, setMeTab, openProduct, buyProduct, unlockProduct, downloadSecret, submitProduct,
    openRedeem, doRedeem, doCheckin, doTip, openVideo, videoAction, openAdmin, verifyAdmin, generateCodes, copyGeneratedCodes,
    loadAdminCards, openCloudConfig, saveCloudConfig, copyCloudSchema });

  async function init() {
    $("statusDot").className = `dot ${Cloud.isCloud ? "on" : "err"}`;
    $("statusText").textContent = Cloud.isCloud ? "云端持久化" : "旧接口兼容";
    document.querySelectorAll(".modal-mask").forEach(mask => mask.addEventListener("click", event => { if (event.target === mask) mask.classList.remove("show"); }));
    Studio.init();
    if (Cloud.isCloud && state.session) await Cloud.profile().catch(async e => { toast(e.message, true); await Cloud.logout(); });
    else if (!Cloud.isCloud && state.legacyToken) await Cloud.profile().catch(() => Cloud.logout());
    else syncUI();
    await loadAll();
  }
  window.addEventListener("DOMContentLoaded", init);

  /* ============================================================
   * Supabase 数据库结构与安全事务
   * 执行位置：Supabase Dashboard → SQL Editor。
   * Auth 设置：允许新注册并关闭 Confirm email（本平台用用户名映射内部邮箱）。
   * 只允许 anon 公钥进入浏览器；service_role 永远不写入前端。
   * 本脚本没有 DROP TABLE、TRUNCATE、DELETE 全表或部署重置逻辑。
   * ============================================================ */
  const SCHEMA_SQL = String.raw`
create extension if not exists pgcrypto;
create schema if not exists private;

create table if not exists public.profiles (
  uid uuid primary key references auth.users(id),
  username text not null unique,
  nickname text not null,
  avatar_url text not null default '',
  bio text not null default '',
  coins integer not null default 50 check (coins >= 0),
  membership text not null default 'none' check (membership in ('none','coin','permanent')),
  membership_expires_at timestamptz,
  tags text[] not null default array['newbie'],
  last_checkin date,
  created_at timestamptz not null default now()
);
create table if not exists public.works (
  id uuid primary key default gen_random_uuid(),
  uid uuid not null references public.profiles(uid),
  author_name text not null,
  title text not null,
  description text not null,
  version text not null,
  version_note text not null,
  category text not null check (category in ('2D','3D')),
  avatar_url text not null,
  html text not null,
  price text not null default '免费试玩',
  pay_enabled boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  uid uuid not null references public.profiles(uid),
  seller_name text not null,
  name text not null,
  description text not null,
  price integer not null check (price > 0),
  cover_url text not null,
  hidden_content text not null,
  hidden_url text not null default '',
  sales integer not null default 0,
  created_at timestamptz not null default now()
);
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id),
  product_name text not null,
  buyer_uid uuid not null references public.profiles(uid),
  seller_uid uuid not null references public.profiles(uid),
  price integer not null,
  created_at timestamptz not null default now(),
  unique(product_id,buyer_uid)
);
create table if not exists public.videos (
  id uuid primary key default gen_random_uuid(),
  uid uuid not null references public.profiles(uid),
  author_name text not null,
  title text not null,
  description text not null default '',
  category text not null check (category in ('实况','PV','教程')),
  cover_url text not null,
  url text not null,
  coins integer not null default 0,
  liked_by uuid[] not null default '{}',
  faved_by uuid[] not null default '{}',
  comments jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create table if not exists public.transactions (
  id bigint generated always as identity primary key,
  uid uuid not null references public.profiles(uid),
  kind text not null,
  delta integer not null default 0,
  note text not null,
  created_at timestamptz not null default now()
);
create table if not exists public.serial_codes (
  code text primary key,
  kind text not null check (kind in ('coins','coin_month','coin_year','permanent','tag_official','tag_certified','tag_popular','tag_developer','tag_newbie')),
  amount integer not null default 0,
  max_uses integer not null default 1 check (max_uses between 1 and 20),
  used_count integer not null default 0,
  created_at timestamptz not null default now()
);
create table if not exists public.serial_redemptions (
  code text not null references public.serial_codes(code),
  uid uuid not null references public.profiles(uid),
  redeemed_at timestamptz not null default now(),
  primary key(code,uid)
);
create table if not exists private.admin_sessions (
  token text primary key,
  expires_at timestamptz not null
);
create table if not exists private.app_config (
  key text primary key,
  value text not null
);
insert into private.app_config(key,value)
values ('admin_password_hash',crypt('131031',gen_salt('bf')))
on conflict (key) do nothing;

create or replace view public.public_profiles as
select uid,username,nickname,avatar_url,tags,membership,created_at from public.profiles;
create or replace view public.works_public as
select id,uid,author_name,title,description as desc,version,version_note,category,avatar_url,html,price,created_at from public.works;
create or replace view public.product_public as
select id,uid,seller_name,name,description as desc,price,cover_url,sales,created_at from public.products;

alter table public.profiles enable row level security;
alter table public.works enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.videos enable row level security;
alter table public.transactions enable row level security;
alter table public.serial_codes enable row level security;
alter table public.serial_redemptions enable row level security;

drop policy if exists "own profile read" on public.profiles;
create policy "own profile read" on public.profiles for select using (uid=auth.uid());
drop policy if exists "public works read" on public.works;
create policy "public works read" on public.works for select using (true);
drop policy if exists "public videos read" on public.videos;
create policy "public videos read" on public.videos for select using (true);
drop policy if exists "own orders read" on public.orders;
create policy "own orders read" on public.orders for select using (buyer_uid=auth.uid() or seller_uid=auth.uid());
drop policy if exists "own transactions read" on public.transactions;
create policy "own transactions read" on public.transactions for select using (uid=auth.uid());

revoke select on public.products from anon,authenticated;
revoke insert,update,delete on public.profiles,public.works,public.videos,public.orders,public.transactions from anon,authenticated;
revoke all on public.serial_codes,public.serial_redemptions from anon,authenticated;
grant select on public.public_profiles,public.works_public,public.product_public to anon,authenticated;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  insert into public.profiles(uid,username,nickname)
  values(new.id,coalesce(nullif(new.raw_user_meta_data->>'username',''),'玩家_'||left(new.id::text,8)),coalesce(nullif(new.raw_user_meta_data->>'nickname',''),'玩家'))
  on conflict(uid) do nothing;
  return new;
end;$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create or replace function public.ensure_profile(p_username text) returns json
language plpgsql security definer set search_path=public as $$
declare v_profile public.profiles;
begin
  if auth.uid() is null then raise exception '请先登录'; end if;
  insert into public.profiles(uid,username,nickname) values(auth.uid(),p_username,p_username) on conflict(uid) do nothing;
  select * into v_profile from public.profiles where uid=auth.uid();
  return to_json(v_profile);
end;$$;

create or replace function public.publish_work(p_data jsonb) returns json
language plpgsql security definer set search_path=public as $$
declare v_uid uuid=auth.uid(); v_name text; v_row public.works;
begin
  if v_uid is null then raise exception '请先登录'; end if;
  if not (p_data->>'category' in ('2D','3D')) then raise exception '分类只能是 2D 或 3D'; end if;
  if coalesce(p_data->>'title','')='' or coalesce(p_data->>'html','')='' or coalesce(p_data->>'avatar_url','')='' then raise exception '名字、头像和作品内容不能为空'; end if;
  if coalesce(p_data->>'version','')='' or coalesce(p_data->>'version_note','')='' then raise exception '版本号和版本公告不能为空'; end if;
  select nickname into v_name from public.profiles where uid=v_uid;
  insert into public.works(uid,author_name,title,description,version,version_note,category,avatar_url,html,pay_enabled)
  values(v_uid,v_name,left(p_data->>'title',40),left(p_data->>'desc',300),left(p_data->>'version',20),left(p_data->>'version_note',300),p_data->>'category',p_data->>'avatar_url',p_data->>'html',false)
  returning * into v_row;
  return to_json(v_row);
end;$$;

create or replace function public.delete_work(p_work_id uuid) returns boolean
language plpgsql security definer set search_path=public as $$
begin
  delete from public.works where id=p_work_id and uid=auth.uid();
  if not found then raise exception '作品不存在或无权删除'; end if;
  return true;
end;$$;

create or replace function public.publish_product(p_data jsonb) returns json
language plpgsql security definer set search_path=public as $$
declare v_uid uuid=auth.uid(); v_name text; v_row public.products;
begin
  if v_uid is null then raise exception '请先登录'; end if;
  if coalesce(p_data->>'name','')='' or coalesce(p_data->>'desc','')='' or coalesce(p_data->>'hidden_content','')='' or coalesce(p_data->>'cover_url','')='' then raise exception '商品字段不完整'; end if;
  if coalesce((p_data->>'price')::integer,0)<=0 then raise exception '价格必须为正整数'; end if;
  select nickname into v_name from public.profiles where uid=v_uid;
  insert into public.products(uid,seller_name,name,description,price,cover_url,hidden_content,hidden_url)
  values(v_uid,v_name,left(p_data->>'name',40),left(p_data->>'desc',500),(p_data->>'price')::integer,p_data->>'cover_url',p_data->>'hidden_content',coalesce(p_data->>'hidden_url',''))
  returning * into v_row;
  return to_json(v_row);
end;$$;

create or replace function public.product_content(p_product_id uuid) returns json
language plpgsql security definer set search_path=public as $$
declare v_uid uuid=auth.uid(); v_product public.products;
begin
  if v_uid is null then raise exception '请先登录'; end if;
  select * into v_product from public.products where id=p_product_id;
  if not found then raise exception '商品不存在'; end if;
  if v_product.uid<>v_uid and not exists(select 1 from public.orders where product_id=p_product_id and buyer_uid=v_uid) then raise exception '购买后才能查看隐藏内容'; end if;
  return json_build_object('hidden_content',v_product.hidden_content,'hidden_url',v_product.hidden_url);
end;$$;

create or replace function public.buy_product(p_product_id uuid) returns json
language plpgsql security definer set search_path=public as $$
declare v_uid uuid=auth.uid(); v_product public.products; v_buyer public.profiles; v_seller public.profiles;
begin
  if v_uid is null then raise exception '请先登录'; end if;
  select * into v_product from public.products where id=p_product_id for update;
  if not found then raise exception '商品不存在'; end if;
  if v_product.uid=v_uid then raise exception '不能购买自己的商品'; end if;
  if exists(select 1 from public.orders where product_id=p_product_id and buyer_uid=v_uid) then
    return json_build_object('msg','你已购买过该商品','hidden_content',v_product.hidden_content,'hidden_url',v_product.hidden_url);
  end if;
  select * into v_buyer from public.profiles where uid=v_uid for update;
  select * into v_seller from public.profiles where uid=v_product.uid for update;
  if v_buyer.coins<v_product.price then raise exception '硬币不足'; end if;
  update public.profiles set coins=coins-v_product.price where uid=v_uid;
  update public.profiles set coins=coins+v_product.price where uid=v_seller.uid;
  update public.products set sales=sales+1 where id=p_product_id;
  insert into public.orders(product_id,product_name,buyer_uid,seller_uid,price) values(p_product_id,v_product.name,v_uid,v_seller.uid,v_product.price);
  insert into public.transactions(uid,kind,delta,note) values(v_uid,'buy',-v_product.price,'购买商品：'||v_product.name),(v_seller.uid,'sell',v_product.price,'售出商品：'||v_product.name);
  return json_build_object('msg','购买成功','hidden_content',v_product.hidden_content,'hidden_url',v_product.hidden_url);
end;$$;

create or replace function public.publish_video(p_data jsonb) returns json
language plpgsql security definer set search_path=public as $$
declare v_uid uuid=auth.uid(); v_name text; v_row public.videos;
begin
  if v_uid is null then raise exception '请先登录'; end if;
  if not (p_data->>'category' in ('实况','PV','教程')) then raise exception '视频分类无效'; end if;
  if coalesce(p_data->>'title','')='' or coalesce(p_data->>'cover_url','')='' or coalesce(p_data->>'url','')='' then raise exception '标题、封面和视频地址不能为空'; end if;
  select nickname into v_name from public.profiles where uid=v_uid;
  insert into public.videos(uid,author_name,title,description,category,cover_url,url)
  values(v_uid,v_name,left(p_data->>'title',60),left(coalesce(p_data->>'desc',''),300),p_data->>'category',p_data->>'cover_url',p_data->>'url') returning * into v_row;
  return to_json(v_row);
end;$$;

create or replace function public.redeem_code(p_code text) returns json
language plpgsql security definer set search_path=public as $$
declare v_uid uuid=auth.uid(); v_code public.serial_codes; v_user public.profiles; v_msg text; v_tag text;
begin
  if v_uid is null then raise exception '请先登录'; end if;
  select * into v_code from public.serial_codes where code=upper(trim(p_code)) for update;
  if not found then raise exception '序列码无效'; end if;
  if v_code.used_count>=v_code.max_uses then raise exception '序列码名额已用完'; end if;
  if exists(select 1 from public.serial_redemptions where code=v_code.code and uid=v_uid) then raise exception '同一 UID 不可重复使用此码'; end if;
  select * into v_user from public.profiles where uid=v_uid for update;
  if v_user.membership='coin' and v_user.membership_expires_at<now() then update public.profiles set membership='none',membership_expires_at=null where uid=v_uid returning * into v_user; end if;
  case v_code.kind
    when 'coins' then update public.profiles set coins=coins+v_code.amount where uid=v_uid; v_msg:='硬币到账 +'||v_code.amount;
    when 'coin_month' then
      if v_user.membership='permanent' then raise exception '永久大会员无需兑换限时会员'; end if;
      update public.profiles set membership='coin',membership_expires_at=greatest(now(),coalesce(v_user.membership_expires_at,now()))+interval '30 days' where uid=v_uid; v_msg:='硬币大会员月卡已激活';
    when 'coin_year' then
      if v_user.membership='permanent' then raise exception '永久大会员无需兑换限时会员'; end if;
      update public.profiles set membership='coin',membership_expires_at=greatest(now(),coalesce(v_user.membership_expires_at,now()))+interval '365 days' where uid=v_uid; v_msg:='硬币大会员年卡已激活';
    when 'permanent' then update public.profiles set membership='permanent',membership_expires_at=null where uid=v_uid; v_msg:='永久大会员已激活';
    else
      v_tag:=replace(v_code.kind,'tag_','');
      update public.profiles set tags=(select array_agg(distinct value) from unnest(v_user.tags||array[v_tag]) as value) where uid=v_uid;
      v_msg:='创作者标签已激活：'||v_tag;
  end case;
  update public.serial_codes set used_count=used_count+1 where code=v_code.code;
  insert into public.serial_redemptions(code,uid) values(v_code.code,v_uid);
  insert into public.transactions(uid,kind,delta,note) values(v_uid,'redeem',case when v_code.kind='coins' then v_code.amount else 0 end,v_msg);
  return json_build_object('msg',v_msg);
end;$$;

create or replace function public.check_in() returns json
language plpgsql security definer set search_path=public as $$
declare v_uid uuid=auth.uid(); v_user public.profiles; v_amount integer;
begin
  if v_uid is null then raise exception '请先登录'; end if;
  select * into v_user from public.profiles where uid=v_uid for update;
  if v_user.last_checkin=current_date then raise exception '今日已签到'; end if;
  if v_user.membership='coin' and v_user.membership_expires_at<now() then v_user.membership:='none'; end if;
  v_amount:=case when v_user.membership='permanent' then 200 when v_user.membership='coin' then 100 else 10 end;
  update public.profiles set coins=coins+v_amount,last_checkin=current_date,membership=v_user.membership,membership_expires_at=case when v_user.membership='none' then null else v_user.membership_expires_at end where uid=v_uid;
  insert into public.transactions(uid,kind,delta,note) values(v_uid,'checkin',v_amount,'每日签到');
  return json_build_object('msg','签到成功，硬币 +'||v_amount,'amount',v_amount);
end;$$;

create or replace function public.tip_coins(p_to_uid uuid,p_amount integer) returns json
language plpgsql security definer set search_path=public as $$
declare v_uid uuid=auth.uid(); v_sender public.profiles;
begin
  if v_uid is null or p_to_uid=v_uid or p_amount<=0 then raise exception '打赏参数无效'; end if;
  select * into v_sender from public.profiles where uid=v_uid for update;
  if v_sender.coins<p_amount then raise exception '硬币不足'; end if;
  update public.profiles set coins=coins-p_amount where uid=v_uid;
  update public.profiles set coins=coins+p_amount where uid=p_to_uid;
  if not found then raise exception '收款用户不存在'; end if;
  insert into public.transactions(uid,kind,delta,note) values(v_uid,'tip_out',-p_amount,'打赏创作者'),(p_to_uid,'tip_in',p_amount,'收到创作者打赏');
  return json_build_object('msg','打赏成功');
end;$$;

create or replace function public.video_like(p_video_id uuid) returns json
language plpgsql security definer set search_path=public as $$
declare v_uid uuid=auth.uid(); v_liked boolean;
begin
  if v_uid is null then raise exception '请先登录'; end if;
  select not(v_uid=any(liked_by)) into v_liked from public.videos where id=p_video_id for update;
  if v_liked is null then raise exception '视频不存在'; end if;
  update public.videos set liked_by=case when v_liked then array_append(liked_by,v_uid) else array_remove(liked_by,v_uid) end where id=p_video_id;
  return json_build_object('liked',v_liked);
end;$$;
create or replace function public.video_fav(p_video_id uuid) returns json
language plpgsql security definer set search_path=public as $$
declare v_uid uuid=auth.uid(); v_faved boolean;
begin
  if v_uid is null then raise exception '请先登录'; end if;
  select not(v_uid=any(faved_by)) into v_faved from public.videos where id=p_video_id for update;
  if v_faved is null then raise exception '视频不存在'; end if;
  update public.videos set faved_by=case when v_faved then array_append(faved_by,v_uid) else array_remove(faved_by,v_uid) end where id=p_video_id;
  return json_build_object('faved',v_faved);
end;$$;
create or replace function public.video_coin(p_video_id uuid,p_amount integer) returns json
language plpgsql security definer set search_path=public as $$
declare v_uid uuid=auth.uid(); v_video public.videos; v_user public.profiles;
begin
  if v_uid is null or p_amount<=0 or p_amount>10000 then raise exception '投币参数无效'; end if;
  select * into v_video from public.videos where id=p_video_id for update;
  select * into v_user from public.profiles where uid=v_uid for update;
  if v_video.uid=v_uid then raise exception '不能给自己的视频投币'; end if;
  if v_user.coins<p_amount then raise exception '硬币不足'; end if;
  update public.profiles set coins=coins-p_amount where uid=v_uid;
  update public.profiles set coins=coins+p_amount where uid=v_video.uid;
  update public.videos set coins=coins+p_amount where id=p_video_id;
  insert into public.transactions(uid,kind,delta,note) values(v_uid,'video_coin_out',-p_amount,'视频投币'),(v_video.uid,'video_coin_in',p_amount,'收到视频投币');
  return json_build_object('msg','投币成功');
end;$$;
create or replace function public.video_comment(p_video_id uuid,p_text text) returns json
language plpgsql security definer set search_path=public as $$
declare v_uid uuid=auth.uid(); v_name text; v_comment jsonb;
begin
  if v_uid is null or length(trim(p_text))=0 then raise exception '留言不能为空'; end if;
  select nickname into v_name from public.profiles where uid=v_uid;
  v_comment:=jsonb_build_object('uid',v_uid,'name',v_name,'text',left(trim(p_text),200),'time',(extract(epoch from now())*1000)::bigint);
  update public.videos set comments=coalesce(comments,'[]'::jsonb)||v_comment where id=p_video_id;
  if not found then raise exception '视频不存在'; end if;
  return json_build_object('msg','留言成功');
end;$$;

create or replace function public.admin_login(p_password text) returns text
language plpgsql security definer set search_path=public,private as $$
declare v_hash text; v_token text;
begin
  select value into v_hash from private.app_config where key='admin_password_hash';
  if v_hash is null or crypt(p_password,v_hash)<>v_hash then raise exception '管理员密码错误'; end if;
  v_token:=encode(gen_random_bytes(32),'hex');
  insert into private.admin_sessions(token,expires_at) values(v_token,now()+interval '30 minutes');
  return v_token;
end;$$;

create or replace function public.admin_generate_codes(p_token text,p_kind text,p_amount integer,p_count integer,p_max_uses integer) returns text[]
language plpgsql security definer set search_path=public,private as $$
declare v_i integer; v_code text; v_codes text[]='{}'; v_uses integer;
begin
  if not exists(select 1 from private.admin_sessions where token=p_token and expires_at>now()) then raise exception '管理员会话无效或已过期'; end if;
  if p_kind not in ('coins','coin_month','coin_year','permanent','tag_official','tag_certified','tag_popular','tag_developer','tag_newbie') then raise exception '序列码类型无效'; end if;
  if p_count<1 or p_count>100 then raise exception '每次生成 1–100 个'; end if;
  if p_kind='coins' and p_amount<=0 then raise exception '硬币面额必须为正数'; end if;
  v_uses:=case when p_kind like 'tag_%' then greatest(1,least(20,p_max_uses)) else 1 end;
  for v_i in 1..p_count loop
    v_code:='DM-'||upper(p_kind)||'-'||upper(encode(gen_random_bytes(8),'hex'));
    insert into public.serial_codes(code,kind,amount,max_uses) values(v_code,p_kind,case when p_kind='coins' then p_amount else 0 end,v_uses);
    v_codes:=array_append(v_codes,v_code);
  end loop;
  return v_codes;
end;$$;

create or replace function public.admin_cards(p_token text) returns json
language plpgsql security definer set search_path=public,private as $$
begin
  if not exists(select 1 from private.admin_sessions where token=p_token and expires_at>now()) then raise exception '管理员会话无效或已过期'; end if;
  return json_build_object(
    'totalCards',(select count(*) from public.serial_codes),
    'stats',(select coalesce(json_agg(json_build_object('kind',kind,'total',total,'left',remaining,'used',redeemed)),'[]'::json) from (select kind,count(*) total,count(*) filter(where used_count<max_uses) remaining,count(*) filter(where used_count>=max_uses) redeemed from public.serial_codes group by kind) s),
    'usedList',(select coalesce(json_agg(json_build_object('code',code,'used_by',uid,'used_at',redeemed_at) order by redeemed_at desc),'[]'::json) from (select code,uid,redeemed_at from public.serial_redemptions order by redeemed_at desc limit 100) r)
  );
end;$$;

insert into storage.buckets(id,name,public) values
('game-avatars','game-avatars',true),('video-covers','video-covers',true),('videos','videos',true),('product-covers','product-covers',true),('avatars','avatars',true)
on conflict(id) do nothing;
drop policy if exists "public asset read" on storage.objects;
create policy "public asset read" on storage.objects for select using (bucket_id in ('game-avatars','video-covers','videos','product-covers','avatars'));
drop policy if exists "own asset upload" on storage.objects;
create policy "own asset upload" on storage.objects for insert to authenticated with check (bucket_id in ('game-avatars','video-covers','videos','product-covers','avatars') and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "own asset update" on storage.objects;
create policy "own asset update" on storage.objects for update to authenticated using (bucket_id in ('game-avatars','video-covers','videos','product-covers','avatars') and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "own asset delete" on storage.objects;
create policy "own asset delete" on storage.objects for delete to authenticated using (bucket_id in ('game-avatars','video-covers','videos','product-covers','avatars') and (storage.foldername(name))[1]=auth.uid()::text);
`;
})();
