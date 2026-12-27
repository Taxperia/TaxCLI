(function initMcpMarketplace(globalObject) {
  // Official vendor-hosted MCP servers reached through a pinned mcp-remote bridge,
  // which performs the OAuth login in the browser and caches tokens in ~/.mcp-auth.
  // The same stdio definition then works for Codex, Claude Code, Gemini, OpenCode and Cursor.
  const MCP_REMOTE = "mcp-remote@0.16.7";
  const remote = (id, name, publisher, url, description, permissions, risk = "medium", extraArgs = [], extra = {}) => Object.freeze({
    id, name, publisher, version: "resmî uzak sunucu", verified: true, description, risk, permissions,
    remote: Object.freeze({ url, ...extra }),
    server: { command: "npx", args: ["-y", MCP_REMOTE, url, ...extraArgs] }
  });
  // Public vendor servers that need no account, so there is nothing to sign in to.
  const open = (id, name, publisher, url, description, permissions) => Object.freeze({
    id, name, publisher, version: "resmî uzak sunucu", verified: true, description, risk: "low", permissions,
    server: { command: "npx", args: ["-y", MCP_REMOTE, url] }
  });
  const catalog = Object.freeze([
    remote("figma", "Figma", "Figma", "https://mcp.figma.com/mcp", "Tasarım dosyalarını, bileşenleri, değişkenleri ve Dev Mode bağlamını ajanlara verir.", ["Figma hesabı (OAuth)", "Tasarım dosyalarını okuma"]),
    remote("notion", "Notion", "Notion", "https://mcp.notion.com/mcp", "Erişebildiğin Notion sayfalarını ve veritabanlarını arar, okur ve günceller.", ["Notion çalışma alanı (OAuth)", "Sayfa okuma ve yazma"]),
    remote("slack", "Slack", "Slack", "https://mcp.slack.com/mcp", "Kanalları ve mesajları arar, okur ve senin adına mesaj gönderebilir.", ["Slack çalışma alanı (OAuth)", "Mesaj okuma ve gönderme"], "high", ["3334", "--static-oauth-client-info", "@${taxcliData}/mcp-oauth/slack.json"], { staticClient: true, callbackUrl: "http://localhost:3334/oauth/callback" }),
    remote("supabase", "Supabase", "Supabase", "https://mcp.supabase.com/mcp", "Projeleri, tabloları, migration ve logları yönetir; SQL çalıştırabilir.", ["Supabase hesabı (OAuth)", "Veritabanı okuma ve yazma"], "high"),
    remote("vercel", "Vercel", "Vercel", "https://mcp.vercel.com", "Projeleri, dağıtımları ve build loglarını inceler; dokümantasyonda arama yapar.", ["Vercel hesabı (OAuth)", "Proje ve dağıtım bilgisi"]),
    remote("linear", "Linear", "Linear", "https://mcp.linear.app/mcp", "Issue, proje ve döngüleri arar; issue oluşturur ve günceller.", ["Linear çalışma alanı (OAuth)", "Issue okuma ve yazma"]),
    remote("atlassian", "Jira ve Confluence", "Atlassian", "https://mcp.atlassian.com/v2/mcp", "Jira işlerini ve Confluence sayfalarını arar, oluşturur ve günceller.", ["Atlassian hesabı (OAuth)", "İş ve sayfa okuma ve yazma"]),
    remote("todoist", "Todoist", "Doist", "https://ai.todoist.net/mcp", "Görevleri ve projeleri listeler, ekler ve tamamlar.", ["Todoist hesabı (OAuth)", "Görev okuma ve yazma"]),
    remote("sentry", "Sentry", "Sentry", "https://mcp.sentry.dev/mcp", "Hataları, olayları ve performans sorunlarını inceler; kök nedeni bulmaya yardım eder.", ["Sentry organizasyonu (OAuth)", "Hata ve olay verisi okuma"]),
    remote("neon", "Neon", "Neon", "https://mcp.neon.tech/mcp", "Postgres projelerini, dalları ve şemaları yönetir; SQL çalıştırabilir.", ["Neon hesabı (OAuth)", "Veritabanı okuma ve yazma"], "high"),
    remote("huggingface", "Hugging Face", "Hugging Face", "https://huggingface.co/mcp", "Modelleri, veri kümelerini, Space’leri ve makaleleri arar.", ["Hugging Face hesabı (OAuth)", "Hub içeriğini okuma"], "low"),
    remote("stripe", "Stripe", "Stripe", "https://mcp.stripe.com", "Müşteri, ödeme ve abonelik verilerini sorgular; Stripe dokümantasyonunda arar.", ["Stripe hesabı (OAuth)", "Ödeme verisi okuma ve yazma"], "high"),
    open("context7", "Context7", "Upstash", "https://mcp.context7.com/mcp", "Kütüphanelerin güncel belgelerini ve kod örneklerini getirir.", ["Ağ erişimi", "Sorgun Context7’ye gönderilir"]),
    open("microsoft-learn", "Microsoft Learn", "Microsoft", "https://learn.microsoft.com/api/mcp", "Resmî Microsoft belgelerinde arama yapar.", ["Ağ erişimi", "Sorgun Microsoft’a gönderilir"]),
    open("deepwiki", "DeepWiki", "Cognition", "https://mcp.deepwiki.com/mcp", "Herkese açık GitHub depolarının belgelerini okur ve soru yanıtlar.", ["Ağ erişimi", "Sorgun DeepWiki’ye gönderilir"]),
    Object.freeze({
      id: "chrome-devtools",
      name: "Chrome DevTools",
      publisher: "Google",
      version: "1.17.0",
      verified: true,
      description: "Kendi profiline dokunmadan, geçici bir Chrome’da sayfa hatalarını, ağı ve performansı inceler.",
      risk: "high",
      permissions: ["Ağ erişimi", "Tarayıcı kontrolü"],
      server: { command: "npx", args: ["-y", "chrome-devtools-mcp@1.17.0", "--isolated", "--no-usage-statistics"] }
    }),
    Object.freeze({
      id: "memory",
      name: "MCP Memory",
      publisher: "Model Context Protocol",
      version: "2026.8.31",
      verified: true,
      description: "Projeler arasında yapılandırılmış bilgi grafiği hafızası.",
      risk: "low",
      permissions: ["Yerel MCP verisi"],
      server: { command: "npx", args: ["-y", "@modelcontextprotocol/server-memory@2026.8.31"] }
    }),
    Object.freeze({
      id: "sequential-thinking",
      name: "Sequential Thinking",
      publisher: "Model Context Protocol",
      version: "2026.8.31",
      verified: true,
      description: "Karmaşık görevlerde kontrollü, aşamalı problem çözme.",
      risk: "low",
      permissions: ["Model bağlamı"],
      server: { command: "npx", args: ["-y", "@modelcontextprotocol/server-sequential-thinking@2026.8.31"] }
    }),
    Object.freeze({
      id: "filesystem",
      name: "Filesystem",
      publisher: "Model Context Protocol",
      version: "2026.8.31",
      verified: true,
      description: "Yalnızca seçili proje klasöründe dosya okuma ve yazma.",
      risk: "medium",
      permissions: ["Proje dosyalarını okuma", "Proje dosyalarını yazma"],
      server: { command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem@2026.8.31", "${workspace}"] }
    }),
    Object.freeze({
      id: "playwright",
      name: "Playwright MCP",
      publisher: "Microsoft",
      version: "0.0.83",
      verified: true,
      description: "İzole tarayıcı otomasyonu ve erişilebilirlik ağacı araçları.",
      risk: "high",
      permissions: ["Ağ erişimi", "Tarayıcı kontrolü"],
      server: { command: "npx", args: ["-y", "@playwright/mcp@0.0.83", "--isolated", "--sandbox", "--block-service-workers"] }
    })
  ]);

  function parseConfig(value) {
    if (!String(value || "").trim()) return { mcpServers: {} };
    const parsed = typeof value === "string" ? JSON.parse(value) : value;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("MCP yapılandırması bir JSON nesnesi olmalıdır.");
    const source = parsed.mcpServers || parsed.servers || {};
    if (!source || typeof source !== "object" || Array.isArray(source)) throw new Error("MCP sunucuları geçersiz.");
    return { ...parsed, mcpServers: { ...source } };
  }

  function installedIds(value) {
    try { return Object.keys(parseConfig(value).mcpServers); } catch { return []; }
  }

  function addServer(value, serverId) {
    const item = catalog.find((entry) => entry.id === serverId);
    if (!item) throw new Error("MCP kataloğu öğesi bulunamadı.");
    const config = parseConfig(value);
    config.mcpServers[item.id] = JSON.parse(JSON.stringify(item.server));
    delete config.servers;
    return JSON.stringify(config, null, 2);
  }

  function removeServer(value, serverId) {
    const config = parseConfig(value);
    delete config.mcpServers[String(serverId || "")];
    delete config.servers;
    return JSON.stringify(config, null, 2);
  }

  const api = { catalog, parseConfig, installedIds, addServer, removeServer };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  globalObject.TaxCliMcpMarketplace = api;
})(typeof window !== "undefined" ? window : globalThis);
