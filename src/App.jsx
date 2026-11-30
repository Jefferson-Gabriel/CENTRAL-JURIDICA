import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  LayoutDashboard,
  MessageSquare,
  Bot,
  Wallet,
  CheckCircle2,
  XCircle,
  Edit3,
  Clock,
  ShieldCheck,
  Calendar,
  TrendingUp,
  Megaphone,
  UserCheck,
  Link2,
  Send,
  Plus,
  Trash2,
  Sun,
  Check,
  Lock,
  LogOut,
  RefreshCw,
  Sparkles,
  Server,
  AlertCircle,
  Sliders,
  FileText,
  Upload,
  Search,
  Download,
  Copy,
  Shield,
  Zap,
  Layers,
  StopCircle,
  Unlink,
} from "lucide-react";

const TOKEN_KEY = "cj_jancieli_auth_token_v1";
const API_URL_KEY = "cj_jancieli_api_url_v1";
const DEFAULT_API_URL = "https://central-juridica-api.onrender.com";

/**
 * Resolve a URL inicial da API (priorizando VITE_API_URL da Vercel).
 */
function getInitialApiUrl() {
  try {
    const envUrl =
      typeof import.meta !== "undefined" && import.meta.env?.VITE_API_URL
        ? String(import.meta.env.VITE_API_URL).trim()
        : "";
    const chosen = (envUrl || DEFAULT_API_URL).replace(/\/+$/, "");
    window.localStorage.setItem(API_URL_KEY, chosen);
    return chosen;
  } catch {
    return DEFAULT_API_URL;
  }
}

/**
 * Formata valores numéricos em Real Brasileiro (BRL).
 */
function formatBRL(value) {
  const num = Number(value) || 0;
  return num.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

/* ============================================================================
   VALIDAÇÃO DE COERÊNCIA LOCAL DAS CREDENCIAIS (ESPELHO DO BACKEND)
============================================================================ */

function isValidHttpsUrlLocal(raw) {
  try {
    const s = String(raw || "").trim();
    if (!s || /\s/.test(s)) return false;
    const u = new URL(s);
    return u.protocol === "https:" && Boolean(u.hostname && u.hostname.includes("."));
  } catch {
    return false;
  }
}

function isValidCpfLocal(rawDigits) {
  const cpf = String(rawDigits || "").replace(/\D/g, "");
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(cpf[i]) * (10 - i);
  let d1 = (sum * 10) % 11;
  if (d1 === 10) d1 = 0;
  if (d1 !== Number(cpf[9])) return false;
  sum = 0;
  for (let i = 0; i < 10; i++) sum += Number(cpf[i]) * (11 - i);
  let d2 = (sum * 10) % 11;
  if (d2 === 10) d2 = 0;
  return d2 === Number(cpf[10]);
}

function isValidCnpjLocal(rawDigits) {
  const cnpj = String(rawDigits || "").replace(/\D/g, "");
  if (cnpj.length !== 14 || /^(\d)\1{13}$/.test(cnpj)) return false;
  const calc = (base, weights) => {
    const sum = weights.reduce((acc, w, idx) => acc + Number(base[idx]) * w, 0);
    const rem = sum % 11;
    return rem < 2 ? 0 : 11 - rem;
  };
  const d1 = calc(cnpj, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  if (d1 !== Number(cnpj[12])) return false;
  const d2 = calc(cnpj, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return d2 === Number(cnpj[13]);
}

function validatePixKeyLocal(raw) {
  const val = String(raw || "").trim();
  if (!val) return { ok: false, error: "Informe uma chave PIX." };
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val)) {
    return { ok: true };
  }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val)) return { ok: true };
  const digits = val.replace(/\D/g, "");
  if (/^[\d.\-\/]+$/.test(val)) {
    if (digits.length === 11 && isValidCpfLocal(digits)) return { ok: true };
    if (digits.length === 14 && isValidCnpjLocal(digits)) return { ok: true };
  }
  if (
    /^\+?[\d\s()\-]+$/.test(val) &&
    ((digits.length === 13 && digits.startsWith("55")) ||
      (digits.length === 11 && /^[1-9]{2}9\d{8}$/.test(digits)))
  ) {
    return { ok: true };
  }
  return {
    ok: false,
    error: "PIX inválido: informe CPF válido, CNPJ válido, e-mail, celular com DDD ou UUID.",
  };
}

function validateConnectionDraftLocal(key, draft = {}) {
  if (key === "whatsappBusinessApi") {
    const phoneId = String(draft.phoneNumberId || "").trim();
    const token = String(draft.accessToken || "").trim();
    const verify = String(draft.verifyToken || "").trim();
    const lawyerPhone = String(draft.lawyerPersonalWhatsApp || "").trim();
    const hasMaskedToken = draft.hasAccessToken && token.includes("••••");

    if (!/^\d{10,25}$/.test(phoneId)) {
      return { ok: false, hint: "Phone Number ID precisa ter 10 a 25 números." };
    }
    if (!hasMaskedToken && (token.length < 30 || /\s/.test(token))) {
      return { ok: false, hint: "Cole o Access Token real da Meta (mínimo 30 caracteres)." };
    }
    if (verify.length < 4 || /\s/.test(verify)) {
      return { ok: false, hint: "Verify Token precisa ter ao menos 4 caracteres sem espaços." };
    }
    if (lawyerPhone) {
      const digits = lawyerPhone.replace(/\D/g, "");
      if (digits.length < 10 || digits.length > 15) {
        return { ok: false, hint: "WhatsApp pessoal deve ter DDI + DDD + número (ex.: 5541999999999)." };
      }
    }
    return { ok: true, hint: "" };
  }

  if (key === "openai") {
    const provider = String(draft.provider || "claude").toLowerCase();
    const apiKey = String(draft.apiKey || "").trim();
    const model = String(draft.model || "").trim();
    const hasMasked = draft.hasApiKey && apiKey.includes("••••");

    if (!model || model.length < 3 || /\s/.test(model)) {
      return { ok: false, hint: "Informe o nome do modelo sem espaços." };
    }
    if (!hasMasked) {
      if (!apiKey || /\s/.test(apiKey)) {
        return { ok: false, hint: "Cole a chave de API real do provedor escolhido." };
      }
      if (provider === "claude" && (!apiKey.startsWith("sk-ant-") || apiKey.length < 25)) {
        return { ok: false, hint: "Chave oficial do Claude começa com 'sk-ant-' (mín. 25 caracteres)." };
      }
      if (provider === "apinex" && (!apiKey.startsWith("sk-") || apiKey.length < 20)) {
        return { ok: false, hint: "Chave do APInex começa com 'sk-apx-' ou 'sk-' (mín. 20 caracteres)." };
      }
      if (provider === "gemini" && (!apiKey.startsWith("AIza") || apiKey.length < 30)) {
        return { ok: false, hint: "Chave do Google Gemini começa com 'AIza' (mín. 30 caracteres)." };
      }
      if (provider === "groq" && (!apiKey.startsWith("gsk_") || apiKey.length < 30)) {
        return { ok: false, hint: "Chave do Groq começa com 'gsk_' (mín. 30 caracteres)." };
      }
      if (
        provider === "openai" &&
        (!apiKey.startsWith("sk-") ||
          apiKey.startsWith("sk-ant-") ||
          apiKey.startsWith("sk-apx-") ||
          apiKey.length < 20)
      ) {
        return { ok: false, hint: "Chave da OpenAI começa com 'sk-' (mín. 20 caracteres)." };
      }
    }
    return { ok: true, hint: "" };
  }

  if (key === "googleCalendar") {
    const calId = String(draft.calendarId || "").trim();
    const token = String(draft.accessToken || "").trim();
    const webhook = String(draft.webhookUrl || "").trim();
    const hasMasked = draft.hasAccessToken && token.includes("••••");

    const validCal =
      calId === "primary" || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(calId);
    if (!validCal) {
      return { ok: false, hint: "Calendar ID deve ser 'primary' ou o e-mail da agenda." };
    }
    if (!token && !webhook && !hasMasked) {
      return { ok: false, hint: "Informe o Access Token do Google ou uma URL https:// de Webhook." };
    }
    if (token && !hasMasked && (token.length < 25 || /\s/.test(token))) {
      return { ok: false, hint: "Access Token do Google deve ter mínimo 25 caracteres sem espaços." };
    }
    if (webhook && !isValidHttpsUrlLocal(webhook)) {
      return { ok: false, hint: "Webhook da agenda precisa ser uma URL válida https://..." };
    }
    return { ok: true, hint: "" };
  }

  if (key === "adsMeta") {
    const adId = String(draft.adAccountId || "").trim();
    const token = String(draft.accessToken || "").trim();
    const webhook = String(draft.webhookUrl || "").trim();
    const hasMasked = draft.hasAccessToken && token.includes("••••");

    if (!/^(act_)?\d{6,25}$/.test(adId)) {
      return { ok: false, hint: "Ad Account ID deve ser 'act_123456789' ou apenas dígitos." };
    }
    if (!hasMasked && (token.length < 30 || /\s/.test(token))) {
      return { ok: false, hint: "Meta Ads Access Token precisa ter mínimo 30 caracteres sem espaços." };
    }
    if (webhook && !isValidHttpsUrlLocal(webhook)) {
      return { ok: false, hint: "Webhook Social Media deve ser uma URL válida https://..." };
    }
    return { ok: true, hint: "" };
  }

  if (key === "financeiroPix") {
    const pix = String(draft.pixKeyHint || "").trim();
    const endpoint = String(draft.endpointUrl || "").trim();
    if (!pix && !endpoint) {
      return { ok: false, hint: "Informe uma Chave PIX válida ou um endpoint https://..." };
    }
    if (pix) {
      const check = validatePixKeyLocal(pix);
      if (!check.ok) return { ok: false, hint: check.error };
    }
    if (endpoint && !isValidHttpsUrlLocal(endpoint)) {
      return { ok: false, hint: "Endpoint financeiro deve começar com https:// e ter domínio válido." };
    }
    return { ok: true, hint: "" };
  }

  return { ok: false, hint: "Integração inválida." };
}

/* ============================================================================
   MOTOR LOCAL DE EXTRAÇÃO, LIMPEZA E TRIAGEM ECONÔMICA DE PDFs (200-400+ PÁGS)
============================================================================ */

const PT_STOPWORDS = new Set([
  "a", "o", "as", "os", "de", "do", "da", "dos", "das", "em", "no", "na",
  "nos", "nas", "um", "uma", "uns", "umas", "para", "por", "com", "sem",
  "que", "se", "ao", "aos", "pelo", "pela", "pelos", "pelas", "sobre",
  "entre", "ate", "como", "mais", "menos", "muito", "muita", "foi", "ser",
  "sao", "esta", "este", "essa", "esse", "isso", "isto", "qual", "quais",
  "quem", "onde", "quando", "porque", "nao", "sim", "mas", "ou", "e", "ja",
  "ter", "tem", "tinha", "foram", "sera", "pode", "podem", "seu", "sua",
  "seus", "suas", "processo", "autos", "pagina", "paginas", "folha", "folhas",
]);

function normalizeSearchStr(str) {
  return String(str || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function loadPdfJsLibrary() {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Ambiente sem navegador."));
  }
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);

  const cdnPairs = [
    {
      lib: "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",
      worker:
        "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js",
    },
    {
      lib: "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js",
      worker:
        "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js",
    },
  ];

  const tryLoad = (index) =>
    new Promise((resolve, reject) => {
      if (index >= cdnPairs.length) {
        reject(
          new Error(
            "Não foi possível carregar o leitor local de PDF. Verifique sua conexão."
          )
        );
        return;
      }
      const pair = cdnPairs[index];
      const script = document.createElement("script");
      script.src = pair.lib;
      script.async = true;
      script.onload = () => {
        if (window.pdfjsLib) {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = pair.worker;
          resolve(window.pdfjsLib);
        } else {
          tryLoad(index + 1).then(resolve).catch(reject);
        }
      };
      script.onerror = () => {
        tryLoad(index + 1).then(resolve).catch(reject);
      };
      document.head.appendChild(script);
    });

  return tryLoad(0);
}

function scoreLegalPageRelevance(pageNum, totalPages, text) {
  if (!text || text.length < 40) return -100;
  const norm = normalizeSearchStr(text);
  let score = 0;

  if (pageNum <= 8) score += 28;
  if (pageNum > Math.max(8, totalPages - 12)) score += 26;

  const highValueTerms = [
    ["sentenca", 26],
    ["dispositivo", 24],
    ["julgo procedente", 28],
    ["julgo improcedente", 28],
    ["parcialmente procedente", 28],
    ["acordao", 24],
    ["decisao", 16],
    ["despacho", 12],
    ["tutela", 16],
    ["liminar", 16],
    ["peticao inicial", 22],
    ["contestacao", 20],
    ["replica", 16],
    ["embargos", 18],
    ["recurso", 16],
    ["apelacao", 16],
    ["agravo", 16],
    ["laudo pericial", 22],
    ["pericia", 15],
    ["audiencia", 15],
    ["depoimento", 15],
    ["testemunha", 14],
    ["liquidacao", 16],
    ["calculo", 12],
    ["homologo", 18],
    ["condeno", 20],
    ["prescricao", 18],
    ["decadencia", 18],
    ["valor da causa", 16],
    ["dos pedidos", 18],
    ["requer a", 12],
    ["intimacao", 10],
    ["prazo", 10],
  ];

  const bureaucracyTerms = [
    ["procuracao ad judicia", -16],
    ["substabelecimento", -16],
    ["comprovante de residencia", -16],
    ["aviso de recebimento", -14],
    ["guia de recolhimento", -14],
    ["certidao de publicacao", -10],
    ["termo de juntada", -10],
    ["fatura de energia", -14],
    ["extrato bancario", -6],
  ];

  for (const [term, weight] of highValueTerms) {
    if (norm.includes(term)) score += weight;
  }
  for (const [term, weight] of bureaucracyTerms) {
    if (norm.includes(term)) score += weight;
  }

  return score;
}

function cleanAndProcessExtractedPages(rawPages, anonymizeLgpd) {
  const totalPages = rawPages.length;
  const lineFreq = new Map();

  for (const p of rawPages) {
    const uniqueLines = new Set(
      String(p.rawText || "")
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => l.length >= 6 && l.length <= 130)
    );
    for (const line of uniqueLines) {
      const key = line.replace(/\d+/g, "#");
      lineFreq.set(key, (lineFreq.get(key) || 0) + 1);
    }
  }

  const repeatThreshold = Math.max(4, Math.floor(totalPages * 0.25));
  const boilerplatePatterns = [
    /^assinado eletronicamente por[:\s].*/i,
    /^documento assinado digitalmente.*/i,
    /^n[uú]mero do documento[:\s].*/i,
    /^n[uú]m\.\s*\d+\s*-\s*p[aá]g\.\s*\d+/i,
    /^p[aá]gina\s*\d+\s*(de|\/)\s*\d+$/i,
    /^fls?\.\s*\d+$/i,
    /^para conferir o original.*$/i,
    /^este documento [eé] c[oó]pia do original.*$/i,
    /^c[oó]digo de verifica[çc][aã]o[:\s].*/i,
    /^chave de acesso[:\s].*/i,
    /^mp\s*2\.200-2\/2001.*/i,
    /^https?:\/\/\S*(pje|esaj|projudi|eproc|tj[a-z]{2}|trt\d*|trf\d*)\S*/i,
  ];

  let rawChars = 0;
  let cleanedChars = 0;
  const scannedPageNumbers = [];

  const pages = rawPages.map((p) => {
    const raw = String(p.rawText || "");
    rawChars += raw.length;

    const lines = raw.split("\n");
    const keptLines = [];
    for (const rawLine of lines) {
      const trimmed = rawLine.replace(/\s+/g, " ").trim();
      if (!trimmed) continue;
      if (boilerplatePatterns.some((rx) => rx.test(trimmed))) continue;
      const freqKey = trimmed.replace(/\d+/g, "#");
      if (trimmed.length <= 130 && (lineFreq.get(freqKey) || 0) >= repeatThreshold) {
        continue;
      }
      keptLines.push(trimmed);
    }

    let text = keptLines.join("\n").replace(/\n{3,}/g, "\n\n").trim();

    if (anonymizeLgpd && text) {
      text = text
        .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, "[CPF-OCULTO]")
        .replace(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g, "[CNPJ-OCULTO]")
        .replace(
          /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
          "[EMAIL-OCULTO]"
        )
        .replace(
          /(?:\+?55\s?)?(?:\(?\d{2}\)?\s?)(?:9?\d{4}[-\s]?\d{4})\b/g,
          "[TEL-OCULTO]"
        );
    }

    cleanedChars += text.length;
    const isScanned = text.length < 40;
    if (isScanned) scannedPageNumbers.push(p.page);

    return {
      page: p.page,
      text,
      isScanned,
      score: scoreLegalPageRelevance(p.page, totalPages, text),
    };
  });

  const charsSavedPct =
    rawChars > 0
      ? Math.max(0, Math.min(95, Math.round(((rawChars - cleanedChars) / rawChars) * 100)))
      : 0;

  return {
    pages,
    totalPages,
    rawChars,
    cleanedChars,
    charsSavedPct,
    scannedPageNumbers,
  };
}

function buildAnalysisChunks(pages, mode = "economy") {
  const usefulPages = pages.filter((p) => !p.isScanned && p.text.length >= 40);
  if (usefulPages.length === 0) {
    return { chunks: [], selectedPagesCount: 0, totalChars: 0 };
  }

  let chosenPages = usefulPages;

  if (mode === "economy") {
    const MAX_ECONOMY_CHARS = 115000;
    const ranked = [...usefulPages].sort((a, b) => b.score - a.score || a.page - b.page);
    const picked = [];
    let accChars = 0;
    for (const p of ranked) {
      if (accChars + p.text.length > MAX_ECONOMY_CHARS && picked.length >= 12) {
        continue;
      }
      picked.push(p);
      accChars += p.text.length;
      if (accChars >= MAX_ECONOMY_CHARS) break;
    }
    chosenPages = picked.sort((a, b) => a.page - b.page);
  }

  const MAX_CHUNK_CHARS = 26000;
  const chunks = [];
  let currentParts = [];
  let currentChars = 0;
  let startPage = null;
  let endPage = null;

  for (const p of chosenPages) {
    const pageBlock = `[PÁGINA ${p.page}]\n${p.text.slice(0, 12000)}\n`;
    if (currentChars + pageBlock.length > MAX_CHUNK_CHARS && currentParts.length > 0) {
      chunks.push({
        pageRange: startPage === endPage ? `${startPage}` : `${startPage}-${endPage}`,
        text: currentParts.join("\n"),
      });
      currentParts = [];
      currentChars = 0;
      startPage = null;
      endPage = null;
    }
    if (startPage === null) startPage = p.page;
    endPage = p.page;
    currentParts.push(pageBlock);
    currentChars += pageBlock.length;
  }

  if (currentParts.length > 0) {
    chunks.push({
      pageRange: startPage === endPage ? `${startPage}` : `${startPage}-${endPage}`,
      text: currentParts.join("\n"),
    });
  }

  const totalChars = chunks.reduce((acc, c) => acc + c.text.length, 0);
  return { chunks, selectedPagesCount: chosenPages.length, totalChars };
}

function findRelevantPagesLocal(pages, question, maxPages = 8) {
  if (!Array.isArray(pages) || pages.length === 0) return [];
  const normQ = normalizeSearchStr(question);
  const tokens = Array.from(
    new Set(
      normQ
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3 && !PT_STOPWORDS.has(w))
    )
  );
  if (tokens.length === 0) return [];

  const scored = [];
  for (const p of pages) {
    if (p.isScanned || !p.text) continue;
    const normT = normalizeSearchStr(p.text);
    let score = 0;
    for (const tk of tokens) {
      if (normT.includes(tk)) {
        const occurrences = normT.split(tk).length - 1;
        score += 4 + Math.min(occurrences, 6);
      }
    }
    if (score > 0) scored.push({ page: p.page, text: p.text, score });
  }

  scored.sort((a, b) => b.score - a.score || a.page - b.page);
  return scored.slice(0, maxPages).sort((a, b) => a.page - b.page);
}

function estimateHaikuCostBRL(estimatedTokens) {
  const usd = (estimatedTokens / 1_000_000) * 0.55;
  const brl = usd * 6.0;
  return brl < 0.01 ? "R$ 0,01" : formatBRL(brl);
}

/* ============================================================================
   APLICAÇÃO PRINCIPAL — CENTRAL JURÍDICA (DRA. JANCIELI CONHAQUI ADVOCACIA)
============================================================================ */

export default function App() {
  const [apiUrl, setApiUrl] = useState(getInitialApiUrl);
  const [token, setToken] = useState(() => {
    try {
      return window.localStorage.getItem(TOKEN_KEY) || "";
    } catch {
      return "";
    }
  });

  // Login
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);
  const [showServerConfig, setShowServerConfig] = useState(false);

  // Estado sincronizado com o servidor
  const [state, setState] = useState(null);
  const [activeTab, setActiveTab] = useState("painel");
  const [syncing, setSyncing] = useState(false);
  const [serverError, setServerError] = useState("");
  const [toast, setToast] = useState("");
  const [busyAction, setBusyAction] = useState("");

  // Aprovações
  const [editingApprovalId, setEditingApprovalId] = useState(null);
  const [editingApprovalText, setEditingApprovalText] = useState("");
  const [approvalFilter, setApprovalFilter] = useState("pendentes");

  // Confirmação segura de limpeza de dados (sem window.confirm)
  const [showResetBox, setShowResetBox] = useState(false);
  const [resetPassword, setResetPassword] = useState("");

  // CRM & Atendimento
  const [selectedClientId, setSelectedClientId] = useState("");
  const [sdrLeadName, setSdrLeadName] = useState("");
  const [sdrLeadPhone, setSdrLeadPhone] = useState("");
  const [sdrLeadArea, setSdrLeadArea] = useState("Direito Trabalhista");
  const [sdrLeadSlot, setSdrLeadSlot] = useState("");
  const [sdrLeadSource, setSdrLeadSource] = useState("WhatsApp Business");
  const [sdrLeadSummary, setSdrLeadSummary] = useState("");
  const [replyDraftInput, setReplyDraftInput] = useState("");
  const [clientDealInput, setClientDealInput] = useState("");

  // Marketing
  const [campaignName, setCampaignName] = useState("");
  const [campaignExternalId, setCampaignExternalId] = useState("");
  const [campaignSpend, setCampaignSpend] = useState("");
  const [campaignLeads, setCampaignLeads] = useState("");
  const [campaignClosedDeals, setCampaignClosedDeals] = useState("");
  const [campaignRevenue, setCampaignRevenue] = useState("");
  const [carouselTopic, setCarouselTopic] = useState("");
  const [carouselArea, setCarouselArea] = useState("Direito Trabalhista");
  const [carouselNotes, setCarouselNotes] = useState("");

  // Financeiro & Caixa (com proteção contra sobrescrita no sync de 15s)
  const [openingBalanceInput, setOpeningBalanceInput] = useState("0");
  const openingBalanceDirtyRef = useRef(false);
  const [txType, setTxType] = useState("entrada");
  const [txClient, setTxClient] = useState("");
  const [txPhone, setTxPhone] = useState("");
  const [txDescription, setTxDescription] = useState("");
  const [txAmount, setTxAmount] = useState("");
  const [txDueDate, setTxDueDate] = useState("");

  // Rotinas
  const [routineTime, setRoutineTime] = useState("");
  const [routineTitle, setRoutineTitle] = useState("");
  const [routineOwner, setRoutineOwner] = useState("Assistente Pessoal");

  // Resumo da manhã
  const [morningBriefPreview, setMorningBriefPreview] = useState("");

  // Configurações / Agentes (com proteção contra sobrescrita no sync de 15s)
  const [morningHourInput, setMorningHourInput] = useState("8");
  const [maxCostInput, setMaxCostInput] = useState("500");
  const [postSaleDaysInput, setPostSaleDaysInput] = useState("5");
  const [trainingPromptInput, setTrainingPromptInput] = useState("");
  const settingsDirtyRef = useRef(false);
  const [editingAgentRuleId, setEditingAgentRuleId] = useState(null);
  const [editingAgentRuleText, setEditingAgentRuleText] = useState("");

  // Modal Vincular Contas (isolado do sync automático)
  const [showConnectModal, setShowConnectModal] = useState(false);
  const [connDrafts, setConnDrafts] = useState({});
  const [connFeedback, setConnFeedback] = useState({});

  // Aba Processos PDF (IA)
  const [pdfRawPages, setPdfRawPages] = useState([]);
  const [pdfFileName, setPdfFileName] = useState("");
  const [pdfFileSizeMb, setPdfFileSizeMb] = useState(0);
  const [pdfExtracting, setPdfExtracting] = useState(false);
  const [pdfExtractProgress, setPdfExtractProgress] = useState({ current: 0, total: 0 });
  const [pdfAnonymizeLgpd, setPdfAnonymizeLgpd] = useState(true);
  const [pdfMode, setPdfMode] = useState("economy");
  const [pdfFocusArea, setPdfFocusArea] = useState("Análise Jurídica Completa");
  const [pdfCustomInstruction, setPdfCustomInstruction] = useState("");
  const [pdfAnalyzing, setPdfAnalyzing] = useState(false);
  const [pdfAnalyzeProgress, setPdfAnalyzeProgress] = useState({
    stepLabel: "",
    current: 0,
    total: 0,
    tokensSoFar: 0,
  });
  const pdfCancelRef = useRef(false);
  const [activeAnalysisId, setActiveAnalysisId] = useState("");
  const [pdfQuestionInput, setPdfQuestionInput] = useState("");
  const [pdfAsking, setPdfAsking] = useState(false);

  const notify = useCallback((msg) => {
    setToast(msg);
    window.clearTimeout(window.__cjToastTimer);
    window.__cjToastTimer = window.setTimeout(() => setToast(""), 4500);
  }, []);

  /**
   * Cliente HTTP autenticado com tratamento de sessão expirada.
   */
  const apiFetch = useCallback(
    async (endpoint, options = {}) => {
      const cleanBase = apiUrl.replace(/\/+$/, "");
      const headers = {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      };
      if (token) headers.Authorization = `Bearer ${token}`;

      const resp = await fetch(`${cleanBase}${endpoint}`, {
        ...options,
        headers,
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.status === 401 && endpoint !== "/api/auth/login") {
        window.localStorage.removeItem(TOKEN_KEY);
        setToken("");
        setState(null);
        throw new Error("Sessão expirada. Faça login novamente.");
      }
      if (!resp.ok) {
        const err = new Error(
          data?.error || data?.message || `Erro HTTP ${resp.status}`
        );
        err.status = resp.status;
        err.retryable = Boolean(data?.retryable);
        throw err;
      }
      return data;
    },
    [apiUrl, token]
  );

  /**
   * Sincroniza o estado do servidor sem apagar o que a Dra. Jancieli estiver digitando.
   */
  const fetchServerState = useCallback(
    async (silent = false) => {
      if (!token) return;
      if (!silent) setSyncing(true);
      try {
        const data = await apiFetch("/api/state");
        setState(data);
        setServerError("");

        if (!openingBalanceDirtyRef.current) {
          setOpeningBalanceInput(
            String(data.morningCashCheck?.openingBalance ?? 0)
          );
        }
        if (!settingsDirtyRef.current) {
          setMorningHourInput(String(data.settings?.morningBriefHour ?? 8));
          setMaxCostInput(String(data.settings?.maxCostPerContract ?? 500));
          setPostSaleDaysInput(String(data.settings?.postSaleDays ?? 5));
          setTrainingPromptInput(String(data.settings?.firmTrainingPrompt || ""));
        }
      } catch (err) {
        setServerError(err.message || "Não foi possível conectar ao servidor.");
      } finally {
        if (!silent) setSyncing(false);
      }
    },
    [apiFetch, token]
  );

  useEffect(() => {
    if (!token) return;
    fetchServerState(false);
    const id = window.setInterval(() => fetchServerState(true), 15000);
    return () => window.clearInterval(id);
  }, [token, fetchServerState]);

  // Carrega os rascunhos das conexões somente ao ABRIR o modal
  const openConnectionsModal = () => {
    if (state?.connections) {
      setConnDrafts(JSON.parse(JSON.stringify(state.connections)));
    }
    setConnFeedback({});
    setShowConnectModal(true);
  };

  // Mantém seleção coerente de cliente no CRM
  useEffect(() => {
    if (!state?.clients) return;
    if (!selectedClientId && state.clients.length > 0) {
      setSelectedClientId(state.clients[0].id);
    } else if (
      selectedClientId &&
      !state.clients.some((c) => c.id === selectedClientId)
    ) {
      setSelectedClientId(state.clients[0]?.id || "");
    }
  }, [state?.clients, selectedClientId]);

  const selectedClient = useMemo(
    () =>
      state?.clients?.find((c) => c.id === selectedClientId) ||
      state?.clients?.[0] ||
      null,
    [state?.clients, selectedClientId]
  );

  useEffect(() => {
    if (selectedClient) {
      setReplyDraftInput(selectedClient.lastReplyDraft || "");
      setClientDealInput(
        selectedClient.dealValue ? String(selectedClient.dealValue) : ""
      );
    } else {
      setReplyDraftInput("");
      setClientDealInput("");
    }
  }, [selectedClient?.id]);

  // Processamento local das páginas do PDF (recalcula instantaneamente se ligar/desligar LGPD)
  const pdfProcessed = useMemo(() => {
    if (!pdfRawPages.length) return null;
    return cleanAndProcessExtractedPages(pdfRawPages, pdfAnonymizeLgpd);
  }, [pdfRawPages, pdfAnonymizeLgpd]);

  const pdfChunkPlan = useMemo(() => {
    if (!pdfProcessed) return null;
    const plan = buildAnalysisChunks(pdfProcessed.pages, pdfMode);
    const estInputTokens = Math.ceil(plan.totalChars / 3.8) + plan.chunks.length * 450;
    const estOutputTokens = plan.chunks.length * 650 + 2200;
    return {
      ...plan,
      estTotalTokens: estInputTokens + estOutputTokens,
      estHaikuCost: estimateHaikuCostBRL(estInputTokens + estOutputTokens),
    };
  }, [pdfProcessed, pdfMode]);

  const activeAnalysis = useMemo(() => {
    const list = state?.processAnalyses || [];
    if (!list.length) return null;
    return list.find((a) => a.id === activeAnalysisId) || list[0];
  }, [state?.processAnalyses, activeAnalysisId]);

  // Métricas derivadas
  const pendingApprovals = useMemo(
    () => (state?.approvals || []).filter((a) => a.status === "pendente"),
    [state?.approvals]
  );

  const cashSummary = useMemo(() => {
    const txs = state?.transactions || [];
    const entradas = txs
      .filter((t) => t.type === "entrada" && t.status === "confirmado")
      .reduce((acc, t) => acc + Number(t.amount || 0), 0);
    const saidas = txs
      .filter((t) => t.type === "saída" && t.status === "confirmado")
      .reduce((acc, t) => acc + Number(t.amount || 0), 0);
    const emCobranca = txs
      .filter((t) => t.type === "cobrança" && t.status !== "pago")
      .reduce((acc, t) => acc + Number(t.amount || 0), 0);
    const saldoDia =
      Number(state?.morningCashCheck?.openingBalance || 0) + entradas - saidas;
    return { entradas, saidas, emCobranca, saldoDia };
  }, [state?.transactions, state?.morningCashCheck?.openingBalance]);

  const connectedCount = useMemo(() => {
    if (!state?.connections) return 0;
    return Object.values(state.connections).filter((c) => c.connected).length;
  }, [state?.connections]);

  /* ==========================================================================
     HANDLERS DE AUTENTICAÇÃO E OPERAÇÃO
  ========================================================================== */

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginError("");
    setLoginLoading(true);
    try {
      const cleanUrl = apiUrl.trim().replace(/\/+$/, "");
      window.localStorage.setItem(API_URL_KEY, cleanUrl);
      const data = await fetch(`${cleanUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: loginPassword }),
      }).then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
        return j;
      });
      window.localStorage.setItem(TOKEN_KEY, data.token);
      setToken(data.token);
      setLoginPassword("");
    } catch (err) {
      setLoginError(
        err.message === "Failed to fetch"
          ? "Servidor acordando ou indisponível. Aguarde 20 segundos e tente novamente."
          : err.message
      );
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = () => {
    window.localStorage.removeItem(TOKEN_KEY);
    setToken("");
    setState(null);
  };

  const handleToggleStrictApproval = async () => {
    if (!state) return;
    setBusyAction("strict");
    try {
      const res = await apiFetch("/api/settings", {
        method: "PATCH",
        body: JSON.stringify({ strictApprovalMode: !state.strictApprovalMode }),
      });
      setState(res.state);
      notify(
        res.state.strictApprovalMode
          ? "Aprovação Obrigatória ATIVADA: nada sai sem sua aprovação."
          : "Modo Flex ATIVADO: envios configurados para disparo direto."
      );
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleSaveGlobalSettings = async (e) => {
    e.preventDefault();
    setBusyAction("settings");
    try {
      const res = await apiFetch("/api/settings", {
        method: "PATCH",
        body: JSON.stringify({
          morningBriefHour: Number(morningHourInput) || 8,
          maxCostPerContract: Number(maxCostInput) || 500,
          postSaleDays: Number(postSaleDaysInput) || 5,
          firmTrainingPrompt: trainingPromptInput,
        }),
      });
      settingsDirtyRef.current = false;
      setState(res.state);
      notify("Configurações e treinamento do escritório salvos com sucesso.");
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  // Aprovar / Rejeitar
  const handleApproveItem = async (id, customText = null) => {
    setBusyAction(`apr-${id}`);
    try {
      const res = await apiFetch(`/api/approvals/${id}/approve`, {
        method: "POST",
        body: JSON.stringify(
          customText !== null ? { proposedAction: customText } : {}
        ),
      });
      setState(res.state);
      setEditingApprovalId(null);
      setEditingApprovalText("");
      notify(`Aprovado! ${res.executionSummary || ""}`);
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleRejectItem = async (id) => {
    setBusyAction(`rej-${id}`);
    try {
      const res = await apiFetch(`/api/approvals/${id}/reject`, {
        method: "POST",
      });
      setState(res.state);
      notify("Rejeitado. Nenhuma ação externa foi disparada.");
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  // CRM & Atendimento
  const handleRegisterLead = async (e) => {
    e.preventDefault();
    if (!sdrLeadName.trim()) return;
    setBusyAction("lead");
    try {
      const res = await apiFetch("/api/clients", {
        method: "POST",
        body: JSON.stringify({
          name: sdrLeadName.trim(),
          phone: sdrLeadPhone.trim(),
          area: sdrLeadArea,
          proposedSlot: sdrLeadSlot.trim(),
          adSource: sdrLeadSource.trim(),
          summary: sdrLeadSummary.trim(),
        }),
      });
      setState(res.state);
      if (res.client?.id) setSelectedClientId(res.client.id);
      setSdrLeadName("");
      setSdrLeadPhone("");
      setSdrLeadSlot("");
      setSdrLeadSummary("");
      notify("Lead registrado e qualificado pelo SDR de IA.");
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleUpdateClientMeta = async (clientId, patch) => {
    setBusyAction(`cli-${clientId}`);
    try {
      const res = await apiFetch(`/api/clients/${clientId}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      setState(res.state);
      notify("Contato atualizado no CRM.");
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleDeleteClient = async (clientId) => {
    setBusyAction(`del-cli-${clientId}`);
    try {
      const res = await apiFetch(`/api/clients/${clientId}`, {
        method: "DELETE",
      });
      setState(res.state);
      notify("Contato removido do CRM.");
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleGenerateAiReply = async () => {
    if (!selectedClient) return;
    setBusyAction("ai-reply");
    try {
      const res = await apiFetch(`/api/clients/${selectedClient.id}/ai-reply`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      setState(res.state);
      setReplyDraftInput(res.draft || "");
      notify("Sugestão gerada pelo Atendimento IA.");
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleSendClientReply = async (e) => {
    e.preventDefault();
    if (!selectedClient || !replyDraftInput.trim()) return;
    setBusyAction("send-reply");
    try {
      const res = await apiFetch(`/api/clients/${selectedClient.id}/reply`, {
        method: "POST",
        body: JSON.stringify({ text: replyDraftInput.trim() }),
      });
      setState(res.state);
      notify(
        state?.strictApprovalMode
          ? "Resposta enviada para a fila de aprovação."
          : "Resposta registrada/enviada."
      );
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleRunPostSale = async () => {
    setBusyAction("pos-venda");
    try {
      const res = await apiFetch("/api/agents/pos-venda/run", {
        method: "POST",
        body: JSON.stringify({}),
      });
      setState(res.state);
      notify(
        res.queued > 0
          ? `Pós-Venda gerou ${res.queued} acompanhamento(s) (prazo: ${res.postSaleDays} dias).`
          : `Nenhum pós-venda pendente hoje (prazo configurado: ${res.postSaleDays} dias).`
      );
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  // Agentes
  const handleToggleAgent = async (agent) => {
    setBusyAction(`ag-${agent.id}`);
    try {
      const res = await apiFetch(`/api/agents/${agent.id}`, {
        method: "PATCH",
        body: JSON.stringify({ active: !agent.active }),
      });
      setState(res.state);
      notify(`${agent.name}: ${!agent.active ? "Ativado" : "Pausado"}.`);
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleSaveAgentRule = async (agentId) => {
    if (!editingAgentRuleText.trim()) return;
    setBusyAction(`ag-rule-${agentId}`);
    try {
      const res = await apiFetch(`/api/agents/${agentId}`, {
        method: "PATCH",
        body: JSON.stringify({ rule: editingAgentRuleText.trim() }),
      });
      setState(res.state);
      setEditingAgentRuleId(null);
      setEditingAgentRuleText("");
      notify("Regra do agente atualizada.");
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  // Marketing
  const handleAddCampaign = async (e) => {
    e.preventDefault();
    if (!campaignName.trim()) return;
    setBusyAction("add-cmp");
    try {
      const res = await apiFetch("/api/campaigns", {
        method: "POST",
        body: JSON.stringify({
          adName: campaignName.trim(),
          externalAdId: campaignExternalId.trim(),
          spend: Number(campaignSpend) || 0,
          leads: Number(campaignLeads) || 0,
          closedDeals: Number(campaignClosedDeals) || 0,
          revenueGenerated: Number(campaignRevenue) || 0,
        }),
      });
      setState(res.state);
      setCampaignName("");
      setCampaignExternalId("");
      setCampaignSpend("");
      setCampaignLeads("");
      setCampaignClosedDeals("");
      setCampaignRevenue("");
      notify("Anúncio registrado e cruzado pelo Gestor de Tráfego IA.");
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleSyncMetaAds = async () => {
    setBusyAction("sync-meta");
    try {
      const res = await apiFetch("/api/agents/trafego/sync", { method: "POST" });
      setState(res.state);
      notify(
        res.result?.syncedFromMeta
          ? `Meta Ads sincronizado! ${res.result.queuedCuts} corte(s) sugerido(s).`
          : `Cruzamento interno concluído (${res.result?.syncNote || "Meta Ads não vinculado"}).`
      );
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleGenerateCarousel = async (e) => {
    e.preventDefault();
    if (!carouselTopic.trim()) return;
    setBusyAction("gen-car");
    try {
      const res = await apiFetch("/api/agents/social/generate", {
        method: "POST",
        body: JSON.stringify({
          topic: carouselTopic.trim(),
          area: carouselArea,
          notes: carouselNotes.trim(),
        }),
      });
      setState(res.state);
      setCarouselTopic("");
      setCarouselNotes("");
      notify("Carrossel de 6 slides gerado pelo Social Media IA.");
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  // Financeiro & Caixa
  const handleMorningCashCheck = async () => {
    setBusyAction("cash-check");
    try {
      const res = await apiFetch("/api/finance/morning-check", {
        method: "POST",
        body: JSON.stringify({
          openingBalance: Number(openingBalanceInput) || 0,
        }),
      });
      openingBalanceDirtyRef.current = false;
      setState(res.state);
      notify(
        `Caixa conferido! ${res.result?.queuedCollections || 0} cobrança(s) em atraso enviada(s) para aprovação.`
      );
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleAddTransaction = async (e) => {
    e.preventDefault();
    if (!txClient.trim() || !txDescription.trim() || !Number(txAmount)) return;
    setBusyAction("add-tx");
    try {
      const res = await apiFetch("/api/transactions", {
        method: "POST",
        body: JSON.stringify({
          type: txType,
          client: txClient.trim(),
          phone: txPhone.trim(),
          description: txDescription.trim(),
          amount: Number(txAmount),
          dueDate: txDueDate.trim(),
        }),
      });
      setState(res.state);
      setTxClient("");
      setTxPhone("");
      setTxDescription("");
      setTxAmount("");
      setTxDueDate("");
      notify(
        txType === "cobrança"
          ? "Cobrança registrada e enviada para aprovação."
          : "Lançamento registrado no caixa."
      );
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleMarkTransactionPaid = async (txId) => {
    setBusyAction(`paid-${txId}`);
    try {
      const res = await apiFetch(`/api/transactions/${txId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "pago" }),
      });
      setState(res.state);
      notify("Pagamento confirmado e contabilizado como entrada no caixa.");
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleDeleteTransaction = async (txId) => {
    setBusyAction(`del-tx-${txId}`);
    try {
      const res = await apiFetch(`/api/transactions/${txId}`, {
        method: "DELETE",
      });
      setState(res.state);
      notify("Lançamento financeiro removido.");
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  // Rotinas & Assistente Pessoal
  const handleAddRoutine = async (e) => {
    e.preventDefault();
    if (!routineTitle.trim()) return;
    setBusyAction("add-rot");
    try {
      const res = await apiFetch("/api/routines", {
        method: "POST",
        body: JSON.stringify({
          time: routineTime.trim(),
          title: routineTitle.trim(),
          owner: routineOwner,
        }),
      });
      setState(res.state);
      setRoutineTime("");
      setRoutineTitle("");
      notify("Rotina adicionada.");
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleToggleRoutine = async (rot) => {
    setBusyAction(`rot-${rot.id}`);
    try {
      const res = await apiFetch(`/api/routines/${rot.id}`, {
        method: "PATCH",
        body: JSON.stringify({ done: !rot.done }),
      });
      setState(res.state);
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleDeleteRoutine = async (rotId) => {
    setBusyAction(`del-rot-${rotId}`);
    try {
      const res = await apiFetch(`/api/routines/${rotId}`, {
        method: "DELETE",
      });
      setState(res.state);
      notify("Rotina removida.");
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleSendMorningBrief = async () => {
    setBusyAction("brief");
    try {
      const res = await apiFetch("/api/agents/assistente/send-morning-brief", {
        method: "POST",
      });
      setState(res.state);
      setMorningBriefPreview(res.result?.text || "");
      notify(
        res.result?.sent
          ? "Resumo da Manhã enviado no WhatsApp da Dra. Jancieli!"
          : `Prévia do Resumo da Manhã gerada (${res.result?.reason || "WhatsApp pessoal pendente"}).`
      );
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleResetDatabase = async (e) => {
    e.preventDefault();
    if (!resetPassword.trim()) return;
    setBusyAction("reset-db");
    try {
      const res = await apiFetch("/api/reset", {
        method: "POST",
        body: JSON.stringify({ password: resetPassword }),
      });
      setState(res.state);
      setResetPassword("");
      setShowResetBox(false);
      notify("Dados operacionais limpos com segurança (contas vinculadas mantidas).");
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  /* ==========================================================================
     VINCULAÇÃO RIGOROSA DE CONTAS (SÓ VINCULA APÓS VALIDAÇÃO REAL NA API)
  ========================================================================== */

  const updateConnDraft = (key, field, value) => {
    setConnDrafts((prev) => ({
      ...prev,
      [key]: {
        ...(prev[key] || {}),
        [field]: value,
      },
    }));
  };

  const handleValidateAndLink = async (key) => {
    const draft = connDrafts[key] || {};
    const localCheck = validateConnectionDraftLocal(key, draft);
    if (!localCheck.ok) {
      setConnFeedback((prev) => ({
        ...prev,
        [key]: { ok: false, message: localCheck.hint },
      }));
      return;
    }

    setBusyAction(`link-${key}`);
    setConnFeedback((prev) => ({
      ...prev,
      [key]: { ok: null, message: "Validando credenciais diretamente na API externa..." },
    }));

    try {
      const res = await apiFetch(`/api/connections/${key}/test`, {
        method: "POST",
        body: JSON.stringify({ fields: draft }),
      });
      if (res.ok && res.state) {
        setState(res.state);
        setConnDrafts((prev) => ({
          ...prev,
          [key]: JSON.parse(JSON.stringify(res.state.connections[key])),
        }));
        setConnFeedback((prev) => ({
          ...prev,
          [key]: { ok: true, message: res.message },
        }));
        notify(res.message);
      } else {
        setConnFeedback((prev) => ({
          ...prev,
          [key]: {
            ok: false,
            message: res.message || "A API externa recusou as credenciais. Conta não vinculada.",
          },
        }));
      }
    } catch (err) {
      setConnFeedback((prev) => ({
        ...prev,
        [key]: { ok: false, message: err.message },
      }));
    } finally {
      setBusyAction("");
    }
  };

  const handleUnlinkConnection = async (key) => {
    setBusyAction(`unlink-${key}`);
    try {
      const res = await apiFetch("/api/connections", {
        method: "POST",
        body: JSON.stringify({ key, fields: { connected: false } }),
      });
      setState(res.state);
      setConnDrafts((prev) => ({
        ...prev,
        [key]: JSON.parse(JSON.stringify(res.state.connections[key])),
      }));
      setConnFeedback((prev) => ({
        ...prev,
        [key]: { ok: null, message: "Conta desvinculada e chaves limpas." },
      }));
      notify("Conta desvinculada.");
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  /* ==========================================================================
     PROCESSOS PDF (IA) — EXTRAÇÃO LOCAL + MAP-REDUCE ECONÔMICO + RAG LOCAL
  ========================================================================== */

  const handleSelectPdfFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      notify("Selecione um arquivo no formato .PDF.");
      return;
    }

    setPdfFileName(file.name);
    setPdfFileSizeMb(Number((file.size / (1024 * 1024)).toFixed(2)));
    setPdfRawPages([]);
    setPdfExtracting(true);
    setPdfExtractProgress({ current: 0, total: 0 });

    try {
      const pdfjsLib = await loadPdfJsLibrary();
      const buffer = await file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
      const total = pdf.numPages;
      setPdfExtractProgress({ current: 0, total });

      const extracted = [];
      for (let i = 1; i <= total; i++) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        let lastY = null;
        let pageText = "";
        for (const item of content.items || []) {
          const str = item.str || "";
          const y = item.transform ? Math.round(item.transform[5]) : null;
          if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
            pageText += "\n";
          } else if (pageText && !pageText.endsWith(" ") && !pageText.endsWith("\n")) {
            pageText += " ";
          }
          pageText += str;
          lastY = y;
        }
        extracted.push({ page: i, rawText: pageText.trim() });
        if (i % 5 === 0 || i === total) {
          setPdfExtractProgress({ current: i, total });
          await new Promise((r) => setTimeout(r, 0));
        }
      }

      setPdfRawPages(extracted);
      notify(`PDF lido localmente: ${total} página(s) extraída(s) no seu navegador.`);
    } catch (err) {
      notify(`Erro ao ler PDF localmente: ${err.message}`);
    } finally {
      setPdfExtracting(false);
    }
  };

  const handleRunPdfAnalysis = async () => {
    if (!pdfProcessed || !pdfChunkPlan || pdfChunkPlan.chunks.length === 0) {
      notify("Anexe primeiro um PDF que possua camada de texto legível.");
      return;
    }

    pdfCancelRef.current = false;
    setPdfAnalyzing(true);
    const totalChunks = pdfChunkPlan.chunks.length;
    setPdfAnalyzeProgress({
      stepLabel: "Iniciando análise por blocos...",
      current: 0,
      total: totalChunks + 1,
      tokensSoFar: 0,
    });

    const chunkSummaries = [];
    let totalIn = 0;
    let totalOut = 0;

    try {
      for (let idx = 0; idx < totalChunks; idx++) {
        if (pdfCancelRef.current) {
          notify("Análise cancelada pela usuária.");
          return;
        }
        const chunk = pdfChunkPlan.chunks[idx];
        setPdfAnalyzeProgress({
          stepLabel: `Analisando bloco ${idx + 1}/${totalChunks} (págs. ${chunk.pageRange})...`,
          current: idx + 1,
          total: totalChunks + 1,
          tokensSoFar: totalIn + totalOut,
        });

        let attempt = 0;
        let chunkRes = null;
        while (attempt < 3) {
          attempt += 1;
          try {
            chunkRes = await apiFetch("/api/process/analyze-chunk", {
              method: "POST",
              body: JSON.stringify({
                fileName: pdfFileName,
                chunkIndex: idx + 1,
                totalChunks,
                pageRange: chunk.pageRange,
                text: chunk.text,
                focusArea: pdfFocusArea,
                customInstruction: pdfCustomInstruction.trim(),
              }),
            });
            break;
          } catch (err) {
            if (err.retryable && attempt < 3 && !pdfCancelRef.current) {
              setPdfAnalyzeProgress((prev) => ({
                ...prev,
                stepLabel: `Limite de velocidade da IA — aguardando ${
                  attempt * 5
                }s antes de retentar bloco ${idx + 1}...`,
              }));
              await new Promise((r) => setTimeout(r, attempt * 5000));
            } else {
              throw err;
            }
          }
        }

        if (chunkRes?.summary) {
          chunkSummaries.push({
            pageRange: chunk.pageRange,
            summary: chunkRes.summary,
          });
          totalIn += Number(chunkRes.usage?.inputTokens || 0);
          totalOut += Number(chunkRes.usage?.outputTokens || 0);
        }

        // Pausa curta entre blocos para evitar bloqueio 429 em contas gratuitas
        if (idx < totalChunks - 1 && !pdfCancelRef.current) {
          await new Promise((r) => setTimeout(r, 1200));
        }
      }

      if (pdfCancelRef.current) {
        notify("Análise cancelada.");
        return;
      }

      setPdfAnalyzeProgress({
        stepLabel: "Consolidando Dossiê Jurídico completo...",
        current: totalChunks + 1,
        total: totalChunks + 1,
        tokensSoFar: totalIn + totalOut,
      });

      const finalRes = await apiFetch("/api/process/consolidate", {
        method: "POST",
        body: JSON.stringify({
          fileName: pdfFileName,
          totalPages: pdfProcessed.totalPages,
          analyzedPages: pdfChunkPlan.selectedPagesCount,
          scannedPages: pdfProcessed.scannedPageNumbers.length,
          mode: pdfMode,
          focusArea: pdfFocusArea,
          customInstruction: pdfCustomInstruction.trim(),
          chunkSummaries,
          tokenStats: {
            inputTokens: totalIn,
            outputTokens: totalOut,
            charsSavedPct: pdfProcessed.charsSavedPct,
          },
        }),
      });

      setState(finalRes.state);
      if (finalRes.record?.id) setActiveAnalysisId(finalRes.record.id);
      notify("Dossiê Jurídico gerado e salvo com sucesso!");
    } catch (err) {
      notify(`Erro na análise do processo: ${err.message}`);
    } finally {
      setPdfAnalyzing(false);
    }
  };

  const handleAskPdfQuestion = async (e) => {
    e.preventDefault();
    if (!activeAnalysis || !pdfQuestionInput.trim()) return;
    setPdfAsking(true);
    try {
      const excerpts =
        pdfProcessed && pdfFileName === activeAnalysis.fileName
          ? findRelevantPagesLocal(pdfProcessed.pages, pdfQuestionInput, 8)
          : [];
      const res = await apiFetch("/api/process/ask", {
        method: "POST",
        body: JSON.stringify({
          analysisId: activeAnalysis.id,
          fileName: activeAnalysis.fileName,
          consolidatedSummary: activeAnalysis.analysis,
          question: pdfQuestionInput.trim(),
          relevantExcerpts: excerpts,
        }),
      });
      setState(res.state);
      setPdfQuestionInput("");
      notify(
        excerpts.length > 0
          ? `Respondido usando apenas ${excerpts.length} página(s) relevante(s) do PDF!`
          : "Respondido com base no dossiê salvo."
      );
    } catch (err) {
      notify(err.message);
    } finally {
      setPdfAsking(false);
    }
  };

  const handleDeleteAnalysis = async (id) => {
    setBusyAction(`del-proc-${id}`);
    try {
      const res = await apiFetch(`/api/process/analyses/${id}`, {
        method: "DELETE",
      });
      setState(res.state);
      if (activeAnalysisId === id) setActiveAnalysisId("");
      notify("Dossiê removido do histórico.");
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleCopyDossier = async (rec) => {
    try {
      await navigator.clipboard.writeText(rec.analysis || "");
      notify("Dossiê copiado para a área de transferência.");
    } catch {
      notify("Não foi possível copiar automaticamente.");
    }
  };

  const handleDownloadDossier = (rec) => {
    const qaBlock = (rec.qaHistory || [])
      .map((q) => `\nPERGUNTA: ${q.question}\nRESPOSTA: ${q.answer}\n`)
      .join("\n");
    const content = `DOSSIÊ JURÍDICO — JANCIELI CONHAQUI ADVOCACIA\nArquivo: ${rec.fileName}\nData: ${rec.createdAt}\nPáginas analisadas: ${rec.analyzedPages}/${rec.totalPages}\nModelo IA: ${rec.model}\n\n${rec.analysis}\n${
      qaBlock ? `\n--- PERGUNTAS COMPLEMENTARES ---\n${qaBlock}` : ""
    }`;
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `dossie-${rec.fileName.replace(/\.pdf$/i, "")}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  /* ==========================================================================
     TELA DE LOGIN (PROTEÇÃO LGPD)
  ========================================================================== */
  if (!token) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-white p-7 shadow-2xl space-y-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-amber-300 font-bold text-base">
              JC
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                Jancieli Conhaqui Advocacia
              </h1>
              <p className="text-xs text-slate-500">
                Central Jurídica • Acesso Restrito (LGPD)
              </p>
            </div>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-slate-500" />
                <span>Senha de Acesso da Dra. Jancieli</span>
              </label>
              <input
                type="password"
                required
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="Digite a senha do escritório"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>

            {showServerConfig && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <Server className="h-3.5 w-3.5 text-slate-500" />
                  <span>Endereço do Servidor (API)</span>
                </label>
                <input
                  type="url"
                  value={apiUrl}
                  onChange={(e) => setApiUrl(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-mono focus:border-slate-900 focus:outline-none"
                />
              </div>
            )}

            {loginError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{loginError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition cursor-pointer"
            >
              {loginLoading ? "Conectando ao servidor..." : "Entrar na Central Jurídica"}
            </button>

            <button
              type="button"
              onClick={() => setShowServerConfig((v) => !v)}
              className="w-full text-center text-[11px] text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              {showServerConfig ? "Ocultar endereço do servidor" : "Alterar endereço do servidor"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  /* ==========================================================================
     ESTADO DE CARREGAMENTO INICIAL
  ========================================================================== */
  if (!state) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-center space-y-4">
        <RefreshCw className="h-8 w-8 text-slate-700 animate-spin" />
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Carregando Central Jurídica...
          </h2>
          <p className="text-xs text-slate-500 mt-1 max-w-sm">
            {serverError ||
              "Conectando ao servidor. Se ficou em repouso na Render, aguarde alguns segundos."}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => fetchServerState(false)}
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            Tentar novamente
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Sair
          </button>
        </div>
      </div>
    );
  }

  const navItems = [
    { id: "painel", label: "Painel Principal", icon: LayoutDashboard },
    { id: "crm", label: "CRM & Atendimento", icon: MessageSquare },
    { id: "processos", label: "Processos PDF (IA)", icon: FileText },
    { id: "agentes", label: "Agentes de IA", icon: Bot },
    { id: "marketing", label: "Marketing", icon: Megaphone },
    { id: "financeiro", label: "Financeiro & Caixa", icon: Wallet },
    { id: "rotinas", label: "Rotinas & Aprovações", icon: CheckCircle2 },
  ];

  const displayedApprovals =
    approvalFilter === "pendentes"
      ? pendingApprovals
      : state.approvals || [];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Toast não-bloqueante */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 max-w-md rounded-xl border border-slate-800 bg-slate-900 px-4 py-3 text-xs sm:text-sm text-white shadow-2xl flex items-center gap-2.5">
          <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Cabeçalho fixo */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-amber-300 font-bold shadow-sm shrink-0">
                JC
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 truncate">
                    {state.firmName}
                  </h1>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                      state.strictApprovalMode
                        ? "bg-amber-50 border-amber-200 text-amber-800"
                        : "bg-indigo-50 border-indigo-200 text-indigo-800"
                    }`}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {state.strictApprovalMode
                      ? "Nada sai sem sua aprovação"
                      : "Modo Flex ativo"}
                  </span>
                </div>
                <p className="text-xs text-slate-500 truncate">
                  {state.lawyerName} • WhatsApp Business •{" "}
                  {serverError ? (
                    <span className="text-rose-600 font-medium">{serverError}</span>
                  ) : (
                    <span>Conectado ao servidor</span>
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => fetchServerState(false)}
                title="Sincronizar agora"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`}
                />
                <span className="hidden sm:inline">Sincronizar</span>
              </button>

              <button
                type="button"
                onClick={openConnectionsModal}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm font-medium text-slate-800 hover:bg-slate-50 transition cursor-pointer"
              >
                <Link2 className="h-4 w-4 text-indigo-600" />
                <span>Vincular Contas ({connectedCount}/5)</span>
              </button>

              <button
                type="button"
                disabled={busyAction === "strict"}
                onClick={handleToggleStrictApproval}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs sm:text-sm font-medium border transition cursor-pointer ${
                  state.strictApprovalMode
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                    : "bg-amber-50 border-amber-200 text-amber-800"
                }`}
              >
                <ShieldCheck className="h-4 w-4" />
                <span>
                  {state.strictApprovalMode ? "Aprovação: ON" : "Aprovação: Flex"}
                </span>
              </button>

              <button
                type="button"
                onClick={handleLogout}
                title="Sair"
                className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Navegação por abas */}
          <nav
            aria-label="Navegação principal"
            className="flex gap-1.5 overflow-x-auto pb-2.5 pt-1"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              const badgeCount =
                item.id === "rotinas" ? pendingApprovals.length : 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`inline-flex items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs sm:text-sm font-medium transition cursor-pointer ${
                    isActive
                      ? "bg-slate-900 text-white shadow-sm"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                  {badgeCount > 0 && (
                    <span
                      className={`ml-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${
                        isActive
                          ? "bg-amber-400 text-slate-950"
                          : "bg-amber-100 text-amber-900"
                      }`}
                    >
                      {badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Conteúdo principal */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* ===================================================================
            1. PAINEL PRINCIPAL
        =================================================================== */}
        {activeTab === "painel" && (
          <div className="space-y-6">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-700">
                    <Sun className="h-4 w-4 text-amber-500" />
                    <span>Resumo da Manhã • Assistente Pessoal</span>
                  </div>
                  <h2 className="text-lg sm:text-xl font-bold text-slate-900">
                    Bom dia, {state.lawyerName}
                  </h2>
                  <p className="text-sm text-slate-600">
                    Acompanhe em uma única tela tudo o que andou no escritório e o que aguarda a sua aprovação.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSendMorningBrief}
                    disabled={busyAction === "brief"}
                    className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800 transition cursor-pointer"
                  >
                    <Send className="h-4 w-4" />
                    <span>
                      {busyAction === "brief"
                        ? "Gerando..."
                        : "Resumo da Manhã no WhatsApp"}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleMorningCashCheck}
                    disabled={busyAction === "cash-check"}
                    className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-medium border transition cursor-pointer ${
                      state.morningCashCheck?.done
                        ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                        : "bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100"
                    }`}
                  >
                    <Wallet className="h-4 w-4" />
                    <span>
                      {state.morningCashCheck?.done
                        ? `Caixa Conferido (${state.morningCashCheck.checkedAt || "Hoje"})`
                        : "Conferir Caixa da Manhã"}
                    </span>
                  </button>
                </div>
              </div>

              {morningBriefPreview && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-indigo-900">
                      Prévia do Resumo da Manhã
                    </span>
                    <button
                      type="button"
                      onClick={() => setMorningBriefPreview("")}
                      className="text-xs text-indigo-700 hover:underline cursor-pointer"
                    >
                      Fechar
                    </button>
                  </div>
                  <pre className="whitespace-pre-wrap font-sans text-xs text-slate-800 leading-relaxed">
                    {morningBriefPreview}
                  </pre>
                </div>
              )}

              {/* KPIs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-4">
                  <div className="flex items-center justify-between text-xs font-medium text-amber-900">
                    <span>Esperando Aprovação</span>
                    <Clock className="h-4 w-4 text-amber-600" />
                  </div>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-2xl font-bold text-slate-900">
                      {pendingApprovals.length}
                    </span>
                    <span className="text-xs text-slate-600">pendentes</span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-600">
                    Mensagens, agendas, cobranças e anúncios retidos.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-700">
                    <span>Caixa do Dia (Saldo)</span>
                    <Wallet className="h-4 w-4 text-emerald-600" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-slate-900">
                    {formatBRL(cashSummary.saldoDia)}
                  </div>
                  <p className="mt-1.5 text-xs text-slate-600">
                    Entradas: {formatBRL(cashSummary.entradas)} • Cobranças:{" "}
                    {formatBRL(cashSummary.emCobranca)}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-700">
                    <span>CRM & Contatos</span>
                    <UserCheck className="h-4 w-4 text-indigo-600" />
                  </div>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-2xl font-bold text-slate-900">
                      {(state.clients || []).length}
                    </span>
                    <span className="text-xs text-slate-600">no CRM</span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-600">
                    Histórico completo visível na tela de atendimento.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-700">
                    <span>Processos & Marketing</span>
                    <TrendingUp className="h-4 w-4 text-purple-600" />
                  </div>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-2xl font-bold text-slate-900">
                      {(state.processAnalyses || []).length}
                    </span>
                    <span className="text-xs text-slate-600">dossiês PDF</span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-600">
                    {(state.campaigns || []).length} anúncios •{" "}
                    {(state.carousels || []).length} carrosséis
                  </p>
                </div>
              </div>
            </section>

            {/* Grade Principal: Aprovações + Log/Rotinas */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <section className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    O Que Tem Para Aprovar ({pendingApprovals.length})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Revise, edite ou aprove para liberar a execução real nas contas vinculadas.
                  </p>
                </div>

                {pendingApprovals.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-6 text-center">
                    <CheckCircle2 className="h-7 w-7 text-emerald-500 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-slate-800">
                      Tudo em dia! Nenhum item pendente de aprovação.
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Novas mensagens de leads, agendamentos, cobranças e carrosséis aparecerão aqui.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {pendingApprovals.map((item) => {
                      const isEditing = editingApprovalId === item.id;
                      return (
                        <div
                          key={item.id}
                          className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-xs font-medium text-indigo-800">
                              {item.category}
                            </span>
                            <span className="text-xs text-slate-500">
                              {item.agent} • {item.createdAt}
                            </span>
                          </div>

                          <div>
                            <h4 className="text-sm font-bold text-slate-900">
                              {item.title}
                            </h4>
                            <p className="text-xs text-slate-500 mt-0.5">
                              Destino: {item.targetContact}
                            </p>
                          </div>

                          {isEditing ? (
                            <div className="space-y-2">
                              <textarea
                                rows={4}
                                value={editingApprovalText}
                                onChange={(e) =>
                                  setEditingApprovalText(e.target.value)
                                }
                                className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs sm:text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                              />
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  disabled={busyAction === `apr-${item.id}`}
                                  onClick={() =>
                                    handleApproveItem(item.id, editingApprovalText)
                                  }
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  <span>Salvar & Aprovar</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingApprovalId(null);
                                    setEditingApprovalText("");
                                  }}
                                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                                >
                                  Cancelar
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <div className="rounded-lg bg-white border border-slate-200/80 p-3 text-xs sm:text-sm text-slate-700 whitespace-pre-wrap">
                                {item.proposedAction}
                              </div>
                              {item.payloadSummary && (
                                <p className="text-[11px] text-slate-500">
                                  {item.payloadSummary}
                                </p>
                              )}
                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  disabled={busyAction === `apr-${item.id}`}
                                  onClick={() => handleApproveItem(item.id)}
                                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition cursor-pointer"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  <span>Aprovar</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingApprovalId(item.id);
                                    setEditingApprovalText(item.proposedAction);
                                  }}
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                  <span>Editar</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={busyAction === `rej-${item.id}`}
                                  onClick={() => handleRejectItem(item.id)}
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-100 transition cursor-pointer"
                                >
                                  <XCircle className="h-3.5 w-3.5" />
                                  <span>Rejeitar</span>
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <div className="lg:col-span-5 space-y-6">
                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                  <h3 className="text-base font-bold text-slate-900">
                    O Que Andou
                  </h3>
                  {(state.activityLog || []).length === 0 ? (
                    <p className="text-xs text-slate-500 rounded-xl border border-slate-100 bg-slate-50 p-4">
                      Nenhuma movimentação registrada ainda.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                      {state.activityLog.slice(0, 30).map((entry) => (
                        <div
                          key={entry.id}
                          className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs text-slate-700 flex gap-2.5"
                        >
                          <span className="font-semibold text-slate-900 shrink-0">
                            {entry.time}
                          </span>
                          <span>{entry.text}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold text-slate-900">
                      Rotinas do Dia
                    </h3>
                    <span className="text-xs text-slate-500">
                      {(state.routines || []).filter((r) => r.done).length}/
                      {(state.routines || []).length} concluídas
                    </span>
                  </div>
                  {(state.routines || []).length === 0 ? (
                    <p className="text-xs text-slate-500 rounded-xl border border-slate-100 bg-slate-50 p-4">
                      Nenhuma rotina cadastrada. Adicione na aba Rotinas & Aprovações.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {state.routines.map((rot) => (
                        <button
                          key={rot.id}
                          type="button"
                          onClick={() => handleToggleRoutine(rot)}
                          className={`w-full text-left rounded-xl border p-3 transition flex items-start gap-3 cursor-pointer ${
                            rot.done
                              ? "border-emerald-200 bg-emerald-50/50 text-slate-500"
                              : "border-slate-200 bg-white hover:bg-slate-50 text-slate-800"
                          }`}
                        >
                          <span
                            className={`mt-0.5 flex h-4 w-4 items-center justify-center rounded border shrink-0 ${
                              rot.done
                                ? "border-emerald-600 bg-emerald-600 text-white"
                                : "border-slate-300 bg-white"
                            }`}
                          >
                            {rot.done && <Check className="h-3 w-3" />}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`text-xs font-semibold ${
                                  rot.done ? "line-through" : ""
                                }`}
                              >
                                {rot.title}
                              </span>
                              <span className="text-[11px] text-slate-400 shrink-0">
                                {rot.time}
                              </span>
                            </div>
                            <span className="text-[11px] text-slate-500">
                              {rot.owner}
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================
            2. CRM & ATENDIMENTO
        =================================================================== */}
        {activeTab === "crm" && (
          <div className="space-y-6">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900">
                    SDR de IA: Entrada de Leads, Qualificação & Agenda
                  </h2>
                  <p className="text-xs text-slate-500">
                    Cadastre manualmente ou receba automaticamente do Webhook do WhatsApp Business.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyAction === "pos-venda"}
                  onClick={handleRunPostSale}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>
                    {busyAction === "pos-venda"
                      ? "Verificando..."
                      : "Rodar Pós-Venda IA"}
                  </span>
                </button>
              </div>

              <form
                onSubmit={handleRegisterLead}
                className="grid grid-cols-1 md:grid-cols-12 gap-2.5"
              >
                <input
                  type="text"
                  required
                  placeholder="Nome do lead/cliente *"
                  value={sdrLeadName}
                  onChange={(e) => setSdrLeadName(e.target.value)}
                  className="md:col-span-3 rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="WhatsApp (ex.: 5541999999999)"
                  value={sdrLeadPhone}
                  onChange={(e) => setSdrLeadPhone(e.target.value)}
                  className="md:col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
                />
                <select
                  value={sdrLeadArea}
                  onChange={(e) => setSdrLeadArea(e.target.value)}
                  className="md:col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm bg-white focus:border-slate-900 focus:outline-none"
                >
                  <option>Direito Trabalhista</option>
                  <option>Direito Cível / Contratos</option>
                  <option>Direito de Família</option>
                  <option>Direito Previdenciário</option>
                  <option>Direito do Consumidor</option>
                  <option>Outro</option>
                </select>
                <input
                  type="text"
                  placeholder="Origem / Anúncio"
                  value={sdrLeadSource}
                  onChange={(e) => setSdrLeadSource(e.target.value)}
                  className="md:col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="Horário sugerido (opcional)"
                  value={sdrLeadSlot}
                  onChange={(e) => setSdrLeadSlot(e.target.value)}
                  className="md:col-span-3 rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="Resumo do caso / mensagem inicial recebida"
                  value={sdrLeadSummary}
                  onChange={(e) => setSdrLeadSummary(e.target.value)}
                  className="md:col-span-10 rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busyAction === "lead"}
                  className="md:col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>{busyAction === "lead" ? "Salvando..." : "Salvar"}</span>
                </button>
              </form>
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <section className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-2.5 max-h-[620px] overflow-y-auto">
                <h3 className="text-sm font-bold text-slate-900 px-1">
                  Contatos no CRM ({(state.clients || []).length})
                </h3>
                {(state.clients || []).length === 0 ? (
                  <p className="text-xs text-slate-500 p-3">
                    Nenhum contato cadastrado ainda.
                  </p>
                ) : (
                  state.clients.map((client) => {
                    const active = selectedClient?.id === client.id;
                    return (
                      <div
                        key={client.id}
                        className={`rounded-xl border p-3 transition ${
                          active
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-slate-200 bg-white hover:bg-slate-50 text-slate-900"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedClientId(client.id)}
                            className="flex-1 text-left min-w-0 cursor-pointer"
                          >
                            <div className="text-sm font-bold truncate">
                              {client.name}
                            </div>
                            <div
                              className={`text-[11px] mt-0.5 truncate ${
                                active ? "text-slate-300" : "text-slate-500"
                              }`}
                            >
                              {client.area} • {client.stage}
                            </div>
                            <div
                              className={`text-[11px] mt-1 truncate ${
                                active ? "text-amber-200" : "text-indigo-700"
                              }`}
                            >
                              Agenda: {client.proposedSlot}
                            </div>
                          </button>
                          <button
                            type="button"
                            title="Remover contato"
                            onClick={() => handleDeleteClient(client.id)}
                            className={`p-1.5 rounded-lg cursor-pointer ${
                              active
                                ? "text-slate-300 hover:bg-white/10 hover:text-rose-300"
                                : "text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            }`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </section>

              <section className="lg:col-span-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col justify-between space-y-4">
                {!selectedClient ? (
                  <p className="text-sm text-slate-500 py-12 text-center">
                    Selecione ou cadastre um contato para abrir o histórico na tela.
                  </p>
                ) : (
                  <>
                    <div className="border-b border-slate-100 pb-3.5 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h3 className="text-base font-bold text-slate-900">
                            {selectedClient.name} • {selectedClient.phone}
                          </h3>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Origem: {selectedClient.adSource} • Área:{" "}
                            {selectedClient.area}
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-medium text-amber-800">
                          <Calendar className="h-3.5 w-3.5" />
                          <span>{selectedClient.proposedSlot}</span>
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={selectedClient.stage}
                          onChange={(e) =>
                            handleUpdateClientMeta(selectedClient.id, {
                              stage: e.target.value,
                            })
                          }
                          className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white focus:border-slate-900 focus:outline-none"
                        >
                          <option>Novo Lead • Aguardando Aprovação</option>
                          <option>Qualificado • Agenda Proposta</option>
                          <option>Reunião Confirmada</option>
                          <option>Contrato Fechado (Cliente Ativo)</option>
                          <option>Pós-Venda / Encerrado</option>
                        </select>

                        <input
                          type="number"
                          step="0.01"
                          placeholder="Valor honorários (R$)"
                          value={clientDealInput}
                          onChange={(e) => setClientDealInput(e.target.value)}
                          className="w-40 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateClientMeta(selectedClient.id, {
                              dealValue: Number(clientDealInput) || 0,
                            })
                          }
                          className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          Salvar Valor
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                      {(selectedClient.history || []).map((msg) => (
                        <div
                          key={msg.id}
                          className={`rounded-xl p-3 text-xs sm:text-sm ${
                            msg.sender === "lead" || msg.sender === "cliente"
                              ? "bg-slate-100 text-slate-900"
                              : "bg-indigo-50/80 border border-indigo-100 text-slate-800"
                          }`}
                        >
                          <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                            <span className="font-semibold uppercase">
                              {msg.sender}
                            </span>
                            <span>{msg.time}</span>
                          </div>
                          <p className="whitespace-pre-wrap">{msg.text}</p>
                        </div>
                      ))}
                    </div>

                    <form
                      onSubmit={handleSendClientReply}
                      className="pt-3 border-t border-slate-100 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="text-xs font-semibold text-slate-700">
                          Resposta na Hora (Histórico completo na tela)
                        </label>
                        <button
                          type="button"
                          disabled={busyAction === "ai-reply"}
                          onClick={handleGenerateAiReply}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 border border-indigo-200 px-2.5 py-1 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 cursor-pointer"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>
                            {busyAction === "ai-reply"
                              ? "Gerando..."
                              : "Gerar com Atendimento IA"}
                          </span>
                        </button>
                      </div>
                      <textarea
                        rows={3}
                        value={replyDraftInput}
                        onChange={(e) => setReplyDraftInput(e.target.value)}
                        placeholder="Escreva ou gere a resposta com IA..."
                        className="w-full rounded-xl border border-slate-300 p-3 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
                      />
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={busyAction === "send-reply"}
                          className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
                        >
                          <Send className="h-4 w-4" />
                          <span>
                            {state.strictApprovalMode
                              ? "Enviar p/ Aprovação"
                              : "Enviar Direto"}
                          </span>
                        </button>
                      </div>
                    </form>
                  </>
                )}
              </section>
            </div>
          </div>
        )}

        {/* ===================================================================
            3. PROCESSOS PDF (IA) — LEITOR ECONÔMICO DE 200 A 400+ PÁGINAS
        =================================================================== */}
        {activeTab === "processos" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 space-y-6">
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
                      <FileText className="h-5 w-5 text-indigo-600" />
                      <span>Analisador Econômico de Processos PDF (200 a 400+ págs)</span>
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      O PDF é lido e limpo 100% no seu navegador (nunca sobrecarrega servidor ou banco), economizando de 70% a 90% em tokens.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800 transition cursor-pointer shrink-0">
                    <Upload className="h-4 w-4" />
                    <span>{pdfFileName ? "Trocar PDF" : "Anexar Processo PDF"}</span>
                    <input
                      type="file"
                      accept=".pdf,application/pdf"
                      onChange={handleSelectPdfFile}
                      className="hidden"
                    />
                  </label>
                </div>

                {pdfExtracting && (
                  <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 space-y-2">
                    <div className="flex justify-between text-xs font-semibold text-indigo-900">
                      <span>Extraindo texto localmente no navegador...</span>
                      <span>
                        {pdfExtractProgress.current}/{pdfExtractProgress.total} págs
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-indigo-200 overflow-hidden">
                      <div
                        className="h-full bg-indigo-600 transition-all"
                        style={{
                          width: `${
                            pdfExtractProgress.total > 0
                              ? Math.round(
                                  (pdfExtractProgress.current /
                                    pdfExtractProgress.total) *
                                    100
                                )
                              : 10
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {pdfProcessed && pdfChunkPlan && (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-900 truncate">
                          {pdfFileName} ({pdfFileSizeMb} MB)
                        </span>
                        <span className="rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 text-xs font-semibold">
                          Lixo PJe/e-SAJ removido: -{pdfProcessed.charsSavedPct}%
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                        <div className="rounded-lg bg-white border border-slate-200 p-2.5">
                          <span className="text-slate-500 block">Páginas no PDF</span>
                          <strong className="text-slate-900 text-sm">
                            {pdfProcessed.totalPages}
                          </strong>
                        </div>
                        <div className="rounded-lg bg-white border border-slate-200 p-2.5">
                          <span className="text-slate-500 block">Páginas a Analisar</span>
                          <strong className="text-indigo-700 text-sm">
                            {pdfChunkPlan.selectedPagesCount} ({pdfChunkPlan.chunks.length} blocos)
                          </strong>
                        </div>
                        <div className="rounded-lg bg-white border border-slate-200 p-2.5">
                          <span className="text-slate-500 block">Tokens Estimados</span>
                          <strong className="text-slate-900 text-sm">
                            ~{pdfChunkPlan.estTotalTokens.toLocaleString("pt-BR")}
                          </strong>
                        </div>
                        <div className="rounded-lg bg-white border border-slate-200 p-2.5">
                          <span className="text-slate-500 block">Ref. Claude Haiku</span>
                          <strong className="text-emerald-700 text-sm">
                            ~{pdfChunkPlan.estHaikuCost}
                          </strong>
                        </div>
                      </div>

                      {pdfProcessed.scannedPageNumbers.length > 0 && (
                        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                          Atenção: <strong>{pdfProcessed.scannedPageNumbers.length} página(s)</strong> parecem ser imagens escaneadas sem texto selecionável (ex.: págs.{" "}
                          {pdfProcessed.scannedPageNumbers.slice(0, 8).join(", ")}
                          {pdfProcessed.scannedPageNumbers.length > 8 ? "..." : ""}).
                        </div>
                      )}
                    </div>

                    {/* Modo de leitura + LGPD */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => setPdfMode("economy")}
                        className={`text-left rounded-xl border p-3.5 transition cursor-pointer ${
                          pdfMode === "economy"
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-slate-200 bg-white hover:bg-slate-50 text-slate-900"
                        }`}
                      >
                        <div className="flex items-center gap-2 font-bold text-xs sm:text-sm">
                          <Zap className="h-4 w-4 text-amber-400" />
                          <span>Modo Ultra-Econômico (Triagem)</span>
                        </div>
                        <p
                          className={`text-[11px] mt-1 ${
                            pdfMode === "economy" ? "text-slate-300" : "text-slate-500"
                          }`}
                        >
                          Prioriza Inicial, Contestação, Sentença, Decisões, Laudos e Cálculos ignorando anexos burocráticos.
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPdfMode("full")}
                        className={`text-left rounded-xl border p-3.5 transition cursor-pointer ${
                          pdfMode === "full"
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-slate-200 bg-white hover:bg-slate-50 text-slate-900"
                        }`}
                      >
                        <div className="flex items-center gap-2 font-bold text-xs sm:text-sm">
                          <Layers className="h-4 w-4 text-indigo-400" />
                          <span>Modo Leitura Integral (Map-Reduce)</span>
                        </div>
                        <p
                          className={`text-[11px] mt-1 ${
                            pdfMode === "full" ? "text-slate-300" : "text-slate-500"
                          }`}
                        >
                          Lê todas as páginas com texto em blocos econômicos e consolida o dossiê completo.
                        </p>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Foco da Análise
                        </label>
                        <select
                          value={pdfFocusArea}
                          onChange={(e) => setPdfFocusArea(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm bg-white focus:border-slate-900 focus:outline-none"
                        >
                          <option>Análise Jurídica Completa</option>
                          <option>Direito Trabalhista (Verbas & Provas)</option>
                          <option>Direito Cível / Contratos</option>
                          <option>Direito de Família / Sucessões</option>
                          <option>Direito Previdenciário (INSS)</option>
                          <option>Análise para Recurso / Contrarrazões</option>
                          <option>Auditoria de Cálculos & Execução</option>
                        </select>
                      </div>

                      <div className="flex items-end">
                        <label className="w-full flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={pdfAnonymizeLgpd}
                            onChange={(e) => setPdfAnonymizeLgpd(e.target.checked)}
                            className="rounded border-slate-300"
                          />
                          <Shield className="h-4 w-4 text-emerald-600 shrink-0" />
                          <span>Anonimizar CPF/CNPJ/E-mail/Tel (LGPD)</span>
                        </label>
                      </div>
                    </div>

                    <input
                      type="text"
                      placeholder="Instrução específica opcional (ex.: Verificar se houve prescrição quinquenal ou cerceamento de defesa)"
                      value={pdfCustomInstruction}
                      onChange={(e) => setPdfCustomInstruction(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
                    />

                    {pdfAnalyzing ? (
                      <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-indigo-900">
                          <span>{pdfAnalyzeProgress.stepLabel}</span>
                          <span>
                            {pdfAnalyzeProgress.current}/{pdfAnalyzeProgress.total} •{" "}
                            {pdfAnalyzeProgress.tokensSoFar.toLocaleString("pt-BR")} tokens
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-indigo-200 overflow-hidden">
                          <div
                            className="h-full bg-indigo-600 transition-all"
                            style={{
                              width: `${
                                pdfAnalyzeProgress.total > 0
                                  ? Math.round(
                                      (pdfAnalyzeProgress.current /
                                        pdfAnalyzeProgress.total) *
                                        100
                                    )
                                  : 10
                              }%`,
                            }}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            pdfCancelRef.current = true;
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
                        >
                          <StopCircle className="h-3.5 w-3.5" />
                          <span>Cancelar Análise</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={handleRunPdfAnalysis}
                        className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800 transition cursor-pointer"
                      >
                        <Sparkles className="h-4 w-4 text-amber-300" />
                        <span>Iniciar Análise Econômica na IA</span>
                      </button>
                    )}
                  </div>
                )}
              </section>

              {/* Visualização do Dossiê + Chat por Busca Local */}
              {activeAnalysis && (
                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                    <div>
                      <h3 className="text-base font-bold text-slate-900">
                        Dossiê: {activeAnalysis.fileName}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {activeAnalysis.createdAt} • {activeAnalysis.analyzedPages}/
                        {activeAnalysis.totalPages} págs •{" "}
                        {(
                          Number(activeAnalysis.inputTokens || 0) +
                          Number(activeAnalysis.outputTokens || 0)
                        ).toLocaleString("pt-BR")}{" "}
                        tokens ({activeAnalysis.model})
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopyDossier(activeAnalysis)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copiar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadDossier(activeAnalysis)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Baixar .TXT</span>
                      </button>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4 max-h-[460px] overflow-y-auto whitespace-pre-wrap text-xs sm:text-sm text-slate-800 leading-relaxed">
                    {activeAnalysis.analysis}
                  </div>

                  {/* Perguntas econômicas via RAG local */}
                  <div className="border-t border-slate-100 pt-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700 flex items-center gap-1.5">
                        <Search className="h-3.5 w-3.5 text-indigo-600" />
                        <span>Perguntar sobre este Processo (Busca Local Econômica)</span>
                      </h4>
                      <span className="text-[11px] text-slate-500">
                        {pdfProcessed && pdfFileName === activeAnalysis.fileName
                          ? "PDF carregado: envia apenas as 8 págs relevantes"
                          : "Responde pelo dossiê salvo (re-anexe o PDF p/ buscar págs)"}
                      </span>
                    </div>

                    {(activeAnalysis.qaHistory || []).length > 0 && (
                      <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                        {activeAnalysis.qaHistory.map((qa) => (
                          <div
                            key={qa.id}
                            className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1.5 text-xs"
                          >
                            <div className="font-bold text-slate-900">
                              P: {qa.question}
                            </div>
                            <div className="text-slate-700 whitespace-pre-wrap">
                              {qa.answer}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {qa.createdAt} • {qa.tokensUsed || 0} tokens
                              {qa.pagesUsed?.length
                                ? ` • Págs. consultadas: ${qa.pagesUsed.join(", ")}`
                                : ""}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <form onSubmit={handleAskPdfQuestion} className="flex gap-2">
                      <input
                        type="text"
                        value={pdfQuestionInput}
                        onChange={(e) => setPdfQuestionInput(e.target.value)}
                        placeholder="Ex.: O que a testemunha disse sobre horas extras? Qual o índice de correção na sentença?"
                        className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={pdfAsking || !pdfQuestionInput.trim()}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer shrink-0"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>{pdfAsking ? "Consultando..." : "Perguntar"}</span>
                      </button>
                    </form>
                  </div>
                </section>
              )}
            </div>

            {/* Histórico Compacto Salvo */}
            <aside className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3 h-fit">
              <h3 className="text-sm font-bold text-slate-900">
                Dossiês Salvos ({(state.processAnalyses || []).length}/40)
              </h3>
              <p className="text-xs text-slate-500">
                Apenas o dossiê compacto é salvo no banco de dados (o PDF bruto fica somente no seu computador).
              </p>

              {(state.processAnalyses || []).length === 0 ? (
                <p className="text-xs text-slate-500 rounded-xl border border-slate-100 bg-slate-50 p-4">
                  Nenhum processo analisado ainda.
                </p>
              ) : (
                <div className="space-y-2.5 max-h-[600px] overflow-y-auto pr-1">
                  {state.processAnalyses.map((rec) => {
                    const isSelected = activeAnalysis?.id === rec.id;
                    return (
                      <div
                        key={rec.id}
                        className={`rounded-xl border p-3 transition ${
                          isSelected
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-slate-200 bg-slate-50/50 hover:bg-slate-100 text-slate-900"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setActiveAnalysisId(rec.id)}
                            className="flex-1 text-left min-w-0 cursor-pointer"
                          >
                            <div className="text-xs font-bold truncate">
                              {rec.fileName}
                            </div>
                            <div
                              className={`text-[11px] mt-0.5 ${
                                isSelected ? "text-slate-300" : "text-slate-500"
                              }`}
                            >
                              {rec.analyzedPages}/{rec.totalPages} págs •{" "}
                              {rec.mode === "economy" ? "Econômico" : "Integral"}
                            </div>
                            <div
                              className={`text-[10px] mt-0.5 ${
                                isSelected ? "text-amber-200" : "text-slate-400"
                              }`}
                            >
                              {rec.createdAt}
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteAnalysis(rec.id)}
                            title="Excluir dossiê"
                            className={`p-1 rounded-lg cursor-pointer ${
                              isSelected
                                ? "text-slate-300 hover:text-rose-300"
                                : "text-slate-400 hover:text-rose-600"
                            }`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </aside>
          </div>
        )}

        {/* ===================================================================
            4. AGENTES DE IA & TREINAMENTO DO ESCRITÓRIO
        =================================================================== */}
        {activeTab === "agentes" && (
          <div className="space-y-6">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <div className="flex items-center gap-2">
                <Sliders className="h-5 w-5 text-indigo-600" />
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900">
                    Parâmetros Globais & Treinamento do Escritório
                  </h2>
                  <p className="text-xs text-slate-500">
                    Cole aqui as diretrizes do Claude da Dra. Jancieli para todos os agentes seguirem o mesmo padrão.
                  </p>
                </div>
              </div>

              <form onSubmit={handleSaveGlobalSettings} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Hora do Resumo da Manhã (0-23h)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="23"
                      value={morningHourInput}
                      onChange={(e) => {
                        settingsDirtyRef.current = true;
                        setMorningHourInput(e.target.value);
                      }}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Custo Máx. por Contrato no Tráfego (R$)
                    </label>
                    <input
                      type="number"
                      min="50"
                      value={maxCostInput}
                      onChange={(e) => {
                        settingsDirtyRef.current = true;
                        setMaxCostInput(e.target.value);
                      }}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Prazo de Pós-Venda (dias)
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={postSaleDaysInput}
                      onChange={(e) => {
                        settingsDirtyRef.current = true;
                        setPostSaleDaysInput(e.target.value);
                      }}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Treinamento do Escritório (Instruções fixas do Claude / Tom de Voz / Regras OAB)
                  </label>
                  <textarea
                    rows={5}
                    value={trainingPromptInput}
                    onChange={(e) => {
                      settingsDirtyRef.current = true;
                      setTrainingPromptInput(e.target.value);
                    }}
                    placeholder="Ex.: Atendemos Direito Trabalhista e Previdenciário com linguagem humana, acolhedora e objetiva. Nunca prometa resultado..."
                    className="w-full rounded-xl border border-slate-300 p-3 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={busyAction === "settings"}
                    className="rounded-xl bg-slate-900 px-5 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
                  >
                    {busyAction === "settings"
                      ? "Salvando..."
                      : "Salvar Parâmetros e Treinamento"}
                  </button>
                </div>
              </form>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  Os 6 Agentes de IA do Escritório
                </h2>
                <p className="text-xs text-slate-500">
                  Ative, pause ou personalize a regra operacional de cada agente.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(state.agents || []).map((ag) => {
                  const isEditingRule = editingAgentRuleId === ag.id;
                  return (
                    <div
                      key={ag.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-slate-900">
                          {ag.name}
                        </h3>
                        <button
                          type="button"
                          onClick={() => handleToggleAgent(ag)}
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold cursor-pointer ${
                            ag.active
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-slate-200 text-slate-600"
                          }`}
                        >
                          {ag.active ? "Ativo" : "Pausado"}
                        </button>
                      </div>
                      <p className="text-xs text-slate-600">{ag.role}</p>

                      {isEditingRule ? (
                        <div className="space-y-2">
                          <textarea
                            rows={3}
                            value={editingAgentRuleText}
                            onChange={(e) =>
                              setEditingAgentRuleText(e.target.value)
                            }
                            className="w-full rounded-lg border border-slate-300 bg-white p-2 text-xs focus:border-slate-900 focus:outline-none"
                          />
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => handleSaveAgentRule(ag.id)}
                              className="rounded-lg bg-slate-900 px-3 py-1 text-xs font-semibold text-white cursor-pointer"
                            >
                              Salvar Regra
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingAgentRuleId(null)}
                              className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs text-slate-700 cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-lg bg-white border border-slate-200 p-2.5 text-xs text-slate-700 flex items-start justify-between gap-2">
                          <div>
                            <span className="font-semibold text-slate-900">
                              Regra:{" "}
                            </span>
                            {ag.rule}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingAgentRuleId(ag.id);
                              setEditingAgentRuleText(ag.rule);
                            }}
                            className="text-slate-400 hover:text-slate-800 cursor-pointer shrink-0"
                            title="Editar regra"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {/* ===================================================================
            5. MARKETING (TRÁFEGO + SOCIAL MEDIA IA)
        =================================================================== */}
        {activeTab === "marketing" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900">
                    Gestor de Tráfego IA: Anúncio x Contrato Fechado
                  </h2>
                  <p className="text-xs text-slate-500">
                    Cruza cada venda com o anúncio de origem e sugere corte para anúncios caros sem retorno.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyAction === "sync-meta"}
                  onClick={handleSyncMetaAds}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${
                      busyAction === "sync-meta" ? "animate-spin" : ""
                    }`}
                  />
                  <span>Sincronizar Meta Ads & Cruzar</span>
                </button>
              </div>

              <form
                onSubmit={handleAddCampaign}
                className="grid grid-cols-1 sm:grid-cols-6 gap-2.5"
              >
                <input
                  type="text"
                  required
                  placeholder="Nome do anúncio *"
                  value={campaignName}
                  onChange={(e) => setCampaignName(e.target.value)}
                  className="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-slate-900 focus:outline-none"
                />
                <input
                  type="number"
                  step="0.01"
                  placeholder="Gasto (R$)"
                  value={campaignSpend}
                  onChange={(e) => setCampaignSpend(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-slate-900 focus:outline-none"
                />
                <input
                  type="number"
                  placeholder="Leads"
                  value={campaignLeads}
                  onChange={(e) => setCampaignLeads(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-slate-900 focus:outline-none"
                />
                <input
                  type="number"
                  placeholder="Contratos"
                  value={campaignClosedDeals}
                  onChange={(e) => setCampaignClosedDeals(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-slate-900 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busyAction === "add-cmp"}
                  className="rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  Registrar
                </button>
                <input
                  type="text"
                  placeholder="Ad ID Meta (opcional)"
                  value={campaignExternalId}
                  onChange={(e) => setCampaignExternalId(e.target.value)}
                  className="sm:col-span-3 rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-slate-900 focus:outline-none"
                />
                <input
                  type="number"
                  step="0.01"
                  placeholder="Receita gerada (R$)"
                  value={campaignRevenue}
                  onChange={(e) => setCampaignRevenue(e.target.value)}
                  className="sm:col-span-3 rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-slate-900 focus:outline-none"
                />
              </form>

              {(state.campaigns || []).length === 0 ? (
                <p className="text-xs text-slate-500 rounded-xl border border-slate-100 bg-slate-50 p-4">
                  Nenhuma campanha registrada ainda.
                </p>
              ) : (
                <div className="space-y-3">
                  {state.campaigns.map((cmp) => {
                    const cpl = cmp.leads > 0 ? cmp.spend / cmp.leads : cmp.spend;
                    return (
                      <div
                        key={cmp.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-bold text-slate-900">
                            {cmp.adName}
                          </span>
                          <span className="rounded-full bg-white border border-slate-200 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                            {cmp.status}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs pt-1">
                          <div className="rounded-lg bg-white p-2 border border-slate-200/70">
                            <span className="text-slate-500 block">Investido</span>
                            <strong className="text-slate-900">
                              {formatBRL(cmp.spend)}
                            </strong>
                          </div>
                          <div className="rounded-lg bg-white p-2 border border-slate-200/70">
                            <span className="text-slate-500 block">Leads / CPL</span>
                            <strong className="text-slate-900">
                              {cmp.leads} ({formatBRL(cpl)})
                            </strong>
                          </div>
                          <div className="rounded-lg bg-white p-2 border border-slate-200/70">
                            <span className="text-slate-500 block">Contratos</span>
                            <strong className="text-emerald-700">
                              {cmp.closedDeals}
                            </strong>
                          </div>
                          <div className="rounded-lg bg-white p-2 border border-slate-200/70">
                            <span className="text-slate-500 block">Receita</span>
                            <strong className="text-indigo-700">
                              {formatBRL(cmp.revenueGenerated || 0)}
                            </strong>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  Social Media IA: Carrosséis (Ética OAB)
                </h2>
                <p className="text-xs text-slate-500">
                  Gera roteiro completo de 6 slides + legenda dentro do Provimento 205/2021 da OAB.
                </p>
              </div>

              <form onSubmit={handleGenerateCarousel} className="space-y-2.5">
                <input
                  type="text"
                  required
                  placeholder="Tema do carrossel (ex.: Direitos na demissão sem justa causa)"
                  value={carouselTopic}
                  onChange={(e) => setCarouselTopic(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
                />
                <select
                  value={carouselArea}
                  onChange={(e) => setCarouselArea(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs sm:text-sm bg-white focus:border-slate-900 focus:outline-none"
                >
                  <option>Direito Trabalhista</option>
                  <option>Direito Previdenciário</option>
                  <option>Direito de Família</option>
                  <option>Direito Cível / Contratos</option>
                  <option>Direito do Consumidor</option>
                </select>
                <input
                  type="text"
                  placeholder="Observações / abordagem desejada (opcional)"
                  value={carouselNotes}
                  onChange={(e) => setCarouselNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busyAction === "gen-car"}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  <Sparkles className="h-4 w-4 text-amber-300" />
                  <span>
                    {busyAction === "gen-car"
                      ? "Gerando 6 slides..."
                      : "Gerar Carrossel com Social Media IA"}
                  </span>
                </button>
              </form>

              {(state.carousels || []).length === 0 ? (
                <p className="text-xs text-slate-500 rounded-xl border border-slate-100 bg-slate-50 p-4">
                  Nenhum carrossel gerado ainda.
                </p>
              ) : (
                <div className="space-y-3 max-h-[520px] overflow-y-auto pr-1">
                  {state.carousels.map((car) => (
                    <div
                      key={car.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-900">
                          {car.title}
                        </span>
                        <span className="text-[11px] font-semibold text-indigo-700 shrink-0">
                          {car.slidesCount} slides
                        </span>
                      </div>
                      {Array.isArray(car.slides) && (
                        <ul className="space-y-1 text-xs text-slate-700">
                          {car.slides.map((s, i) => (
                            <li
                              key={i}
                              className="rounded-lg bg-white border border-slate-200/70 px-2.5 py-1.5"
                            >
                              {s}
                            </li>
                          ))}
                        </ul>
                      )}
                      {car.caption && (
                        <p className="text-[11px] text-slate-600 bg-white rounded-lg p-2 border border-slate-200/70">
                          <strong>Legenda:</strong> {car.caption}
                        </p>
                      )}
                      <span className="inline-block text-[11px] font-semibold text-slate-700">
                        Status: {car.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* ===================================================================
            6. FINANCEIRO & CAIXA (COMPLETO E RESTAURADO)
        =================================================================== */}
        {activeTab === "financeiro" && (
          <div className="space-y-6">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900">
                    Financeiro IA: Caixa do Dia & Cobrança de Atrasados
                  </h2>
                  <p className="text-xs text-slate-500">
                    Conferência matinal do caixa, registro de entradas/saídas e geração de cobranças com PIX para aprovação.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-slate-600">Saldo Inicial:</span>
                    <input
                      type="number"
                      step="0.01"
                      value={openingBalanceInput}
                      onChange={(e) => {
                        openingBalanceDirtyRef.current = true;
                        setOpeningBalanceInput(e.target.value);
                      }}
                      className="w-32 rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={busyAction === "cash-check"}
                    onClick={handleMorningCashCheck}
                    className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold cursor-pointer ${
                      state.morningCashCheck?.done
                        ? "bg-emerald-100 text-emerald-900 hover:bg-emerald-200"
                        : "bg-slate-900 text-white hover:bg-slate-800"
                    }`}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>
                      {busyAction === "cash-check"
                        ? "Conferindo..."
                        : "Conferir Caixa & Gerar Cobranças"}
                    </span>
                  </button>
                </div>
              </div>

              {/* Cards financeiros */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <span className="text-xs text-slate-500">Saldo do Caixa do Dia</span>
                  <div className="text-2xl font-bold text-slate-900 mt-1">
                    {formatBRL(cashSummary.saldoDia)}
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
                  <span className="text-xs text-emerald-900">Entradas Confirmadas</span>
                  <div className="text-2xl font-bold text-emerald-700 mt-1">
                    {formatBRL(cashSummary.entradas)}
                  </div>
                </div>
                <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-4">
                  <span className="text-xs text-rose-900">Saídas Confirmadas</span>
                  <div className="text-2xl font-bold text-rose-700 mt-1">
                    {formatBRL(cashSummary.saidas)}
                  </div>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
                  <span className="text-xs text-amber-900">Cobranças em Aberto</span>
                  <div className="text-2xl font-bold text-amber-900 mt-1">
                    {formatBRL(cashSummary.emCobranca)}
                  </div>
                </div>
              </div>

              {/* Formulário de novo lançamento */}
              <form
                onSubmit={handleAddTransaction}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-2 border-t border-slate-100"
              >
                <select
                  value={txType}
                  onChange={(e) => setTxType(e.target.value)}
                  className="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm bg-white focus:border-slate-900 focus:outline-none"
                >
                  <option value="entrada">Entrada</option>
                  <option value="saída">Saída</option>
                  <option value="cobrança">Cobrança (Atraso)</option>
                </select>
                <input
                  type="text"
                  required
                  placeholder="Cliente / referência *"
                  value={txClient}
                  onChange={(e) => setTxClient(e.target.value)}
                  className="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="WhatsApp (p/ cobrança)"
                  value={txPhone}
                  onChange={(e) => setTxPhone(e.target.value)}
                  className="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
                />
                <input
                  type="text"
                  required
                  placeholder="Descrição (ex.: Parcela 2/4) *"
                  value={txDescription}
                  onChange={(e) => setTxDescription(e.target.value)}
                  className="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
                />
                <input
                  type="number"
                  step="0.01"
                  required
                  placeholder="Valor (R$) *"
                  value={txAmount}
                  onChange={(e) => setTxAmount(e.target.value)}
                  className="sm:col-span-1 rounded-xl border border-slate-300 px-2.5 py-2 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
                />
                <input
                  type="date"
                  value={txDueDate}
                  onChange={(e) => setTxDueDate(e.target.value)}
                  title="Data de vencimento"
                  className="sm:col-span-2 rounded-xl border border-slate-300 px-2.5 py-2 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busyAction === "add-tx"}
                  className="sm:col-span-1 rounded-xl bg-slate-900 px-3 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  Lançar
                </button>
              </form>

              {/* Lista de lançamentos */}
              {(state.transactions || []).length === 0 ? (
                <p className="text-xs text-slate-500 rounded-xl border border-slate-100 bg-slate-50 p-4">
                  Nenhum lançamento financeiro registrado ainda.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {state.transactions.map((tx) => (
                    <div
                      key={tx.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5 text-xs sm:text-sm"
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase ${
                              tx.type === "entrada"
                                ? "bg-emerald-100 text-emerald-800"
                                : tx.type === "saída"
                                ? "bg-rose-100 text-rose-800"
                                : "bg-amber-100 text-amber-900"
                            }`}
                          >
                            {tx.type}
                          </span>
                          <span className="font-bold text-slate-900">
                            {tx.client}
                          </span>
                          <span className="text-slate-500">
                            • {tx.description}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Registrado às {tx.time}
                          {tx.dueDate ? ` • Venc.: ${tx.dueDate}` : ""}
                          {tx.phone ? ` • Tel: ${tx.phone}` : ""}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                          {tx.status}
                        </span>
                        <span className="font-bold text-slate-900">
                          {formatBRL(tx.amount)}
                        </span>
                        {tx.type === "cobrança" && (
                          <button
                            type="button"
                            onClick={() => handleMarkTransactionPaid(tx.id)}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                          >
                            Dar Baixa (Pago)
                          </button>
                        )}
                        <button
                          type="button"
                          title="Excluir lançamento"
                          onClick={() => handleDeleteTransaction(tx.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* ===================================================================
            7. ROTINAS & APROVAÇÕES (COMPLETO E RESTAURADO)
        =================================================================== */}
        {activeTab === "rotinas" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900">
                    Central de Aprovações ({pendingApprovals.length} pendentes)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Histórico completo de todas as solicitações aprovadas, pendentes e rejeitadas.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-xl border border-slate-200 p-0.5 bg-slate-50 text-xs">
                    <button
                      type="button"
                      onClick={() => setApprovalFilter("pendentes")}
                      className={`rounded-lg px-2.5 py-1 font-medium cursor-pointer ${
                        approvalFilter === "pendentes"
                          ? "bg-slate-900 text-white"
                          : "text-slate-600"
                      }`}
                    >
                      Pendentes ({pendingApprovals.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setApprovalFilter("todas")}
                      className={`rounded-lg px-2.5 py-1 font-medium cursor-pointer ${
                        approvalFilter === "todas"
                          ? "bg-slate-900 text-white"
                          : "text-slate-600"
                      }`}
                    >
                      Todas ({(state.approvals || []).length})
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowResetBox((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Limpar Dados</span>
                  </button>
                </div>
              </div>

              {showResetBox && (
                <form
                  onSubmit={handleResetDatabase}
                  className="rounded-xl border border-rose-200 bg-rose-50 p-4 space-y-2.5"
                >
                  <p className="text-xs font-semibold text-rose-900">
                    Confirmação de Segurança: digite a senha da Dra. Jancieli para limpar os dados operacionais (suas contas vinculadas serão mantidas).
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="password"
                      required
                      placeholder="Senha da Dra. Jancieli"
                      value={resetPassword}
                      onChange={(e) => setResetPassword(e.target.value)}
                      className="flex-1 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={busyAction === "reset-db"}
                      className="rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
                    >
                      Confirmar Limpeza
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowResetBox(false);
                        setResetPassword("");
                      }}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700 cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                </form>
              )}

              {displayedApprovals.length === 0 ? (
                <p className="text-xs text-slate-500 rounded-xl border border-slate-100 bg-slate-50 p-4">
                  Nenhuma solicitação nesta visualização.
                </p>
              ) : (
                <div className="space-y-3">
                  {displayedApprovals.map((item) => {
                    const isEditing = editingApprovalId === item.id;
                    return (
                      <div
                        key={item.id}
                        className="rounded-xl border border-slate-200 p-4 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-indigo-700">
                            {item.category} • {item.agent}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              item.status === "pendente"
                                ? "bg-amber-100 text-amber-900"
                                : item.status === "aprovado"
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-rose-100 text-rose-800"
                            }`}
                          >
                            {item.status}
                          </span>
                        </div>
                        <h3 className="text-sm font-bold text-slate-900">
                          {item.title}
                        </h3>

                        {isEditing ? (
                          <div className="space-y-2">
                            <textarea
                              rows={3}
                              value={editingApprovalText}
                              onChange={(e) =>
                                setEditingApprovalText(e.target.value)
                              }
                              className="w-full rounded-lg border border-slate-300 p-2 text-xs"
                            />
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  handleApproveItem(item.id, editingApprovalText)
                                }
                                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                              >
                                Salvar & Aprovar
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingApprovalId(null)}
                                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs cursor-pointer"
                              >
                                Cancelar
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="text-xs text-slate-700 whitespace-pre-wrap">
                            {item.proposedAction}
                          </p>
                        )}

                        {item.executionSummary && (
                          <p className="text-[11px] text-emerald-700 font-medium">
                            Execução: {item.executionSummary}
                          </p>
                        )}

                        {item.status === "pendente" && !isEditing && (
                          <div className="flex flex-wrap gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => handleApproveItem(item.id)}
                              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                            >
                              Aprovar
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingApprovalId(item.id);
                                setEditingApprovalText(item.proposedAction);
                              }}
                              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRejectItem(item.id)}
                              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                            >
                              Rejeitar
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4 h-fit">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  Rotinas Diárias do Escritório
                </h2>
                <p className="text-xs text-slate-500">
                  Adicione as rotinas do dia e marque conforme forem concluídas.
                </p>
              </div>

              <form onSubmit={handleAddRoutine} className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    placeholder="Horário (ex.: 09:00)"
                    value={routineTime}
                    onChange={(e) => setRoutineTime(e.target.value)}
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
                  />
                  <select
                    value={routineOwner}
                    onChange={(e) => setRoutineOwner(e.target.value)}
                    className="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm bg-white focus:border-slate-900 focus:outline-none"
                  >
                    <option>Assistente Pessoal</option>
                    <option>Financeiro IA</option>
                    <option>SDR + Marketing IA</option>
                    <option>Atendimento & Pós-Venda IA</option>
                    <option>Dra. Jancieli</option>
                  </select>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    placeholder="Descrição da rotina *"
                    value={routineTitle}
                    onChange={(e) => setRoutineTitle(e.target.value)}
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={busyAction === "add-rot"}
                    className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer shrink-0"
                  >
                    Adicionar
                  </button>
                </div>
              </form>

              {(state.routines || []).length === 0 ? (
                <p className="text-xs text-slate-500 rounded-xl border border-slate-100 bg-slate-50 p-4">
                  Nenhuma rotina cadastrada ainda.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {state.routines.map((rot) => (
                    <div
                      key={rot.id}
                      className={`rounded-xl border p-3.5 transition flex items-start justify-between gap-2 ${
                        rot.done
                          ? "border-emerald-200 bg-emerald-50/50 text-slate-500"
                          : "border-slate-200 bg-white text-slate-900"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleToggleRoutine(rot)}
                        className="flex-1 text-left flex items-start gap-3 cursor-pointer"
                      >
                        <span
                          className={`mt-0.5 flex h-4 w-4 items-center justify-center rounded border shrink-0 ${
                            rot.done
                              ? "border-emerald-600 bg-emerald-600 text-white"
                              : "border-slate-300 bg-white"
                          }`}
                        >
                          {rot.done && <Check className="h-3 w-3" />}
                        </span>
                        <div className="flex-1">
                          <div className="flex justify-between gap-2">
                            <span
                              className={`text-xs sm:text-sm font-semibold ${
                                rot.done ? "line-through" : ""
                              }`}
                            >
                              {rot.title}
                            </span>
                            <span className="text-xs text-slate-400 shrink-0">
                              {rot.time}
                            </span>
                          </div>
                          <span className="text-xs text-slate-500">
                            {rot.owner}
                          </span>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteRoutine(rot.id)}
                        title="Remover rotina"
                        className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {/* =====================================================================
          MODAL: VINCULAR CONTAS (VALIDAÇÃO DE COERÊNCIA + TESTE REAL OBRIGATÓRIO)
      ===================================================================== */}
      {showConnectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
          <div className="w-full max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4 my-6">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Vincular Contas — Validação Real Obrigatória
                </h2>
                <p className="text-xs text-slate-500">
                  Nenhuma conta é marcada como vinculada sem passar na análise de coerência e no teste real direto na API externa.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowConnectModal(false)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Fechar
              </button>
            </div>

            <div className="space-y-4 max-h-[72vh] overflow-y-auto pr-1">
              {/* 1. WHATSAPP BUSINESS */}
              {(() => {
                const key = "whatsappBusinessApi";
                const d = connDrafts[key] || {};
                const check = validateConnectionDraftLocal(key, d);
                const fb = connFeedback[key];
                const isConnected = Boolean(state.connections?.[key]?.connected);
                return (
                  <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-slate-900">
                            1. WhatsApp Business + Meta Cloud API
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              isConnected
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {isConnected ? "Vinculado" : "Não vinculado"}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {state.connections?.[key]?.lastSync}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        {isConnected && (
                          <button
                            type="button"
                            onClick={() => handleUnlinkConnection(key)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                          >
                            <Unlink className="h-3.5 w-3.5" />
                            <span>Desvincular</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={!check.ok || busyAction === `link-${key}`}
                          onClick={() => handleValidateAndLink(key)}
                          className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                        >
                          {busyAction === `link-${key}`
                            ? "Validando..."
                            : "Validar e Vincular"}
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        placeholder="Phone Number ID (só números) *"
                        value={d.phoneNumberId || ""}
                        onChange={(e) =>
                          updateConnDraft(key, "phoneNumberId", e.target.value)
                        }
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                      />
                      <input
                        type="text"
                        placeholder="Access Token da Meta (EAA...) *"
                        value={d.accessToken || ""}
                        onChange={(e) =>
                          updateConnDraft(key, "accessToken", e.target.value)
                        }
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                      />
                      <input
                        type="text"
                        placeholder="Verify Token do Webhook *"
                        value={d.verifyToken || ""}
                        onChange={(e) =>
                          updateConnDraft(key, "verifyToken", e.target.value)
                        }
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                      />
                      <input
                        type="text"
                        placeholder="WhatsApp Dra. Jancieli p/ Resumo (5541...)"
                        value={d.lawyerPersonalWhatsApp || ""}
                        onChange={(e) =>
                          updateConnDraft(
                            key,
                            "lawyerPersonalWhatsApp",
                            e.target.value
                          )
                        }
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                      />
                    </div>

                    {!check.ok && (
                      <p className="text-[11px] text-amber-700">{check.hint}</p>
                    )}
                    {fb && (
                      <p
                        className={`text-xs font-medium ${
                          fb.ok === true
                            ? "text-emerald-700"
                            : fb.ok === false
                            ? "text-rose-700"
                            : "text-indigo-700"
                        }`}
                      >
                        {fb.message}
                      </p>
                    )}
                  </div>
                );
              })()}

              {/* 2. MOTOR DE IA */}
              {(() => {
                const key = "openai";
                const d = connDrafts[key] || {};
                const check = validateConnectionDraftLocal(key, d);
                const fb = connFeedback[key];
                const isConnected = Boolean(state.connections?.[key]?.connected);
                return (
                  <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-slate-900">
                            2. Motor de IA (Claude / APInex / Gemini / Groq / OpenAI)
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              isConnected
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {isConnected ? "Vinculado" : "Não vinculado"}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {state.connections?.[key]?.lastSync}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        {isConnected && (
                          <button
                            type="button"
                            onClick={() => handleUnlinkConnection(key)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                          >
                            <Unlink className="h-3.5 w-3.5" />
                            <span>Desvincular</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={!check.ok || busyAction === `link-${key}`}
                          onClick={() => handleValidateAndLink(key)}
                          className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                        >
                          {busyAction === `link-${key}`
                            ? "Testando IA..."
                            : "Validar e Vincular"}
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <select
                        value={d.provider || "claude"}
                        onChange={(e) => {
                          const prov = e.target.value;
                          const defaultModel =
                            prov === "claude"
                              ? "claude-haiku-5-5"
                              : prov === "apinex"
                              ? "free/claude-sonnet-4.6"
                              : prov === "gemini"
                              ? "gemini-2.5-flash"
                              : prov === "groq"
                              ? "llama-3.3-70b-versatile"
                              : "gpt-4o-mini";
                          setConnDrafts((prev) => ({
                            ...prev,
                            openai: {
                              ...(prev.openai || {}),
                              provider: prov,
                              model: defaultModel,
                            },
                          }));
                        }}
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs bg-white focus:border-slate-900 focus:outline-none"
                      >
                        <option value="claude">Anthropic Claude (Oficial)</option>
                        <option value="apinex">APInex (Check-in Grátis)</option>
                        <option value="gemini">Google Gemini (Grátis)</option>
                        <option value="groq">Groq Llama (Grátis)</option>
                        <option value="openai">OpenAI (ChatGPT)</option>
                      </select>

                      <input
                        type="text"
                        placeholder="API Key real *"
                        value={d.apiKey || ""}
                        onChange={(e) => {
                          const val = e.target.value.trim();
                          let nextProv = d.provider || "claude";
                          let nextModel = d.model ?? "";
                          if (val.startsWith("sk-ant-")) {
                            nextProv = "claude";
                            if (!nextModel.includes("claude")) {
                              nextModel = "claude-haiku-5-5";
                            }
                          } else if (val.startsWith("sk-apx-")) {
                            nextProv = "apinex";
                            if (!nextModel.startsWith("free/")) {
                              nextModel = "free/claude-sonnet-4.6";
                            }
                          } else if (val.startsWith("AIza")) {
                            nextProv = "gemini";
                            if (!nextModel.includes("gemini")) {
                              nextModel = "gemini-2.5-flash";
                            }
                          } else if (val.startsWith("gsk_")) {
                            nextProv = "groq";
                            if (!nextModel.includes("llama")) {
                              nextModel = "llama-3.3-70b-versatile";
                            }
                          } else if (val.startsWith("sk-") && nextProv !== "apinex") {
                            nextProv = "openai";
                            if (!nextModel.startsWith("gpt-")) {
                              nextModel = "gpt-4o-mini";
                            }
                          }
                          setConnDrafts((prev) => ({
                            ...prev,
                            openai: {
                              ...(prev.openai || {}),
                              apiKey: val,
                              provider: nextProv,
                              model: nextModel,
                            },
                          }));
                        }}
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                      />

                      <input
                        type="text"
                        placeholder="Modelo *"
                        value={d.model ?? ""}
                        onChange={(e) =>
                          updateConnDraft(key, "model", e.target.value)
                        }
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                      />
                    </div>

                    {!check.ok && (
                      <p className="text-[11px] text-amber-700">{check.hint}</p>
                    )}
                    {fb && (
                      <p
                        className={`text-xs font-medium ${
                          fb.ok === true
                            ? "text-emerald-700"
                            : fb.ok === false
                            ? "text-rose-700"
                            : "text-indigo-700"
                        }`}
                      >
                        {fb.message}
                      </p>
                    )}
                  </div>
                );
              })()}

              {/* 3. GOOGLE CALENDAR */}
              {(() => {
                const key = "googleCalendar";
                const d = connDrafts[key] || {};
                const check = validateConnectionDraftLocal(key, d);
                const fb = connFeedback[key];
                const isConnected = Boolean(state.connections?.[key]?.connected);
                return (
                  <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-slate-900">
                            3. Agenda da Dra. Jancieli (Google Calendar)
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              isConnected
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {isConnected ? "Vinculado" : "Não vinculado"}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {state.connections?.[key]?.lastSync}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        {isConnected && (
                          <button
                            type="button"
                            onClick={() => handleUnlinkConnection(key)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                          >
                            <Unlink className="h-3.5 w-3.5" />
                            <span>Desvincular</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={!check.ok || busyAction === `link-${key}`}
                          onClick={() => handleValidateAndLink(key)}
                          className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                        >
                          {busyAction === `link-${key}`
                            ? "Validando..."
                            : "Validar e Vincular"}
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        placeholder="Calendar ID (primary ou e-mail) *"
                        value={d.calendarId || ""}
                        onChange={(e) =>
                          updateConnDraft(key, "calendarId", e.target.value)
                        }
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                      />
                      <input
                        type="text"
                        placeholder="Google OAuth Access Token"
                        value={d.accessToken || ""}
                        onChange={(e) =>
                          updateConnDraft(key, "accessToken", e.target.value)
                        }
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                      />
                      <input
                        type="url"
                        placeholder="Ou Webhook Agenda (https://...)"
                        value={d.webhookUrl || ""}
                        onChange={(e) =>
                          updateConnDraft(key, "webhookUrl", e.target.value)
                        }
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                      />
                    </div>

                    {!check.ok && (
                      <p className="text-[11px] text-amber-700">{check.hint}</p>
                    )}
                    {fb && (
                      <p
                        className={`text-xs font-medium ${
                          fb.ok === true
                            ? "text-emerald-700"
                            : fb.ok === false
                            ? "text-rose-700"
                            : "text-indigo-700"
                        }`}
                      >
                        {fb.message}
                      </p>
                    )}
                  </div>
                );
              })()}

              {/* 4. META ADS & SOCIAL MEDIA */}
              {(() => {
                const key = "adsMeta";
                const d = connDrafts[key] || {};
                const check = validateConnectionDraftLocal(key, d);
                const fb = connFeedback[key];
                const isConnected = Boolean(state.connections?.[key]?.connected);
                return (
                  <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-slate-900">
                            4. Meta Ads & Social Media
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              isConnected
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {isConnected ? "Vinculado" : "Não vinculado"}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {state.connections?.[key]?.lastSync}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        {isConnected && (
                          <button
                            type="button"
                            onClick={() => handleUnlinkConnection(key)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                          >
                            <Unlink className="h-3.5 w-3.5" />
                            <span>Desvincular</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={!check.ok || busyAction === `link-${key}`}
                          onClick={() => handleValidateAndLink(key)}
                          className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                        >
                          {busyAction === `link-${key}`
                            ? "Validando..."
                            : "Validar e Vincular"}
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        placeholder="Ad Account ID (act_...) *"
                        value={d.adAccountId || ""}
                        onChange={(e) =>
                          updateConnDraft(key, "adAccountId", e.target.value)
                        }
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                      />
                      <input
                        type="text"
                        placeholder="Meta Ads Access Token *"
                        value={d.accessToken || ""}
                        onChange={(e) =>
                          updateConnDraft(key, "accessToken", e.target.value)
                        }
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                      />
                      <input
                        type="url"
                        placeholder="Webhook Social (opcional https://...)"
                        value={d.webhookUrl || ""}
                        onChange={(e) =>
                          updateConnDraft(key, "webhookUrl", e.target.value)
                        }
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                      />
                    </div>

                    {!check.ok && (
                      <p className="text-[11px] text-amber-700">{check.hint}</p>
                    )}
                    {fb && (
                      <p
                        className={`text-xs font-medium ${
                          fb.ok === true
                            ? "text-emerald-700"
                            : fb.ok === false
                            ? "text-rose-700"
                            : "text-indigo-700"
                        }`}
                      >
                        {fb.message}
                      </p>
                    )}
                  </div>
                );
              })()}

              {/* 5. FINANCEIRO / PIX */}
              {(() => {
                const key = "financeiroPix";
                const d = connDrafts[key] || {};
                const check = validateConnectionDraftLocal(key, d);
                const fb = connFeedback[key];
                const isConnected = Boolean(state.connections?.[key]?.connected);
                return (
                  <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-slate-900">
                            5. Financeiro / Cobrança / PIX
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              isConnected
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {isConnected ? "Vinculado" : "Não vinculado"}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {state.connections?.[key]?.lastSync}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        {isConnected && (
                          <button
                            type="button"
                            onClick={() => handleUnlinkConnection(key)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                          >
                            <Unlink className="h-3.5 w-3.5" />
                            <span>Desvincular</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={!check.ok || busyAction === `link-${key}`}
                          onClick={() => handleValidateAndLink(key)}
                          className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                        >
                          {busyAction === `link-${key}`
                            ? "Validando..."
                            : "Validar e Vincular"}
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        placeholder="Chave PIX real (CPF, CNPJ, E-mail, Celular ou UUID)"
                        value={d.pixKeyHint || ""}
                        onChange={(e) =>
                          updateConnDraft(key, "pixKeyHint", e.target.value)
                        }
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                      />
                      <input
                        type="url"
                        placeholder="Endpoint financeiro (opcional https://...)"
                        value={d.endpointUrl || ""}
                        onChange={(e) =>
                          updateConnDraft(key, "endpointUrl", e.target.value)
                        }
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                      />
                    </div>

                    {!check.ok && (
                      <p className="text-[11px] text-amber-700">{check.hint}</p>
                    )}
                    {fb && (
                      <p
                        className={`text-xs font-medium ${
                          fb.ok === true
                            ? "text-emerald-700"
                            : fb.ok === false
                            ? "text-rose-700"
                            : "text-indigo-700"
                        }`}
                      >
                        {fb.message}
                      </p>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}